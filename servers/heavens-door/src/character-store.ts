import { ragLimitTokens } from "./rag-store.ts";
import { cardEditorFields, exportedCardFile } from "./card-fields.ts"; // T280
import type { CardFileTexts } from "./character-api.ts"; // T280
import {
    existsSync,
    lstatSync,
    readFileSync,
    rmSync,
    statSync,
} from "node:fs";
import { characterFolderNames } from "./recent-errors.ts"; // v0.8.22.49: the one rule of which folders are Characters'

import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import {
    DEFAULT_TYPING_SECONDS_PER_CHARACTER,
    loadCharacterCardFromPng,
    normalizeTypingSecondsPerCharacter,
    replaceCharacterImageInPng,
    updateCharacterYaoriConfigInPng,
    updateCharacterCardInPng,
    valuesField,
    type CharacterCardYaoriConfig,
} from "./character-card.ts";
import { assertKnownCognitionFields, characterType, consultParts, normalizeCognitionOverrides, webSearchLimitOffer, type CharacterType, type CognitionOverrides } from "./cognition.ts";
import { chooseDefaultCharacterModelId } from "./character-model-default.ts";
import { settingsDefaultModel } from "./custom-model-files.ts"; // T339: the Character's own copy of the settings' default AI model
import { serverEmbedding, serverEmbeddingRegistered, type EmbeddingSummary } from "./embedding-summary.ts";
import { embeddingSummaryFor, type EmbeddingUsable } from "./embedding-choice.ts";
import { inPullDownOrder, localModelLabel, localModelRegistered, shownModelLabel, validateImageModels, validateModels, type ModelPricing, type ModelsFile } from "./models-file.ts";
import { PENDING_IMAGE_MODELS_FILE, parsePendingImageModels, imageEntriesWithChange } from "./image-server-choice.ts"; // v0.8.18.8; v0.8.19.14 imageEntriesWithChange
import { PENDING_CUSTOM_MODELS_FILE, parsePendingCustomModels, withRetiredModels } from "./custom-models.ts"; // v0.8.18.11 (T191: withRetiredModels)
import { serviceSettings } from "./service-settings.ts";
import { requiredStoredJson, storedJson, storedObject, storedText } from "./stored-file.ts";
import { PENDING_MODEL_FILE, parsePendingModel } from "./pending-model.ts";
import { storedModelsFile } from "./stored-models.ts";
import { storedFeatures, type StoredFeatures } from "./features-file.ts";
import { apiKeySlotDefaultEnv } from "./new-character-settings.ts"; // v0.8.22.61: the one rule of a key's DEF
import { storedLocalRecord, type CharacterLocalRecord } from "./character-folder.ts";
import { characterPort } from "./character-process.ts";
import { acquireCharacterOwnership, releaseCharacterOwnership, CharacterOwnershipConflictError, type CharacterOwnershipHandle } from "./character-ownership.ts";
import { starterOwnEnvNames } from "./console-windows.ts";
import { birthdayInYear, localDateIn, manualPubertyTransition } from "./puberty-rules.ts";
import { assertZoneToldForSavedDate, heavensDoorTimeZone } from "./time-zone.ts"; // T330
import { replaceFileDurableSync } from "./durable-file.ts";
import { cyberizedIdentity, normalizeCyberizationRecord, type CyberizationRecord } from "./cyberization-rules.ts";
import { checkedPersonas } from "./personas.ts"; // T132
import { validatedPersonas } from "./card-rules.ts"; // T132 (R10): the GET reads the list by the Character's rule

/**
 * v0.8.13.22: "unspecified" (Not set) is Human without reproductive settings; it can be changed once to male / female / diverse.
 * v0.8.15.26: the list is cognition.ts CHARACTER_TYPES.
 */
export type CharacterSex = CharacterType;
export type PreCyberizationSex = "male" | "female" | "diverse";
export type ApiKeyProvider = "anthropic" | "google" | "sakana" | "openai" | "meta" | "xai" | "mistral" | "deepseek" | "moonshot" | "local" | "router"; // v0.8.15.152: "local", a local LLM; v0.8.19.219: "router", an OpenAI-compatible router; T171: "mistral"

export type CharacterConfig = {
    id: string;
    name: string;
    cardFile: string;
    birthDate: string;
    model: string;
    // v0.8.18.11: no imageModel (the image model is the AI model's field in models.json; the card's of 0.8.18.10 is not read)
    cognition?: CognitionOverrides;
    webSearch?: boolean;
    /** v0.8.10.14: use the card's system_prompt / post_history_instructions for utterances (off when absent). */
    cardSystemPrompt?: boolean;
    cardPostHistoryInstructions?: boolean;
    /** v0.8.11.3: Akane Chat may show the Active Context hover on this Character's avatar (off when absent). */
    activeContextHover?: boolean;
    /** T280: a new individual chat opens with one of the card's greetings (off: first_mes only). */
    cardGreetingChoice?: boolean;
    /** T339: its AI model follows the default AI model of the settings (the editor's [Auto] of Cognition / Memory; the Character takes the model itself). Off when absent. */
    modelFollowsDefault?: boolean;
    /** v0.8.11.3: Human types' typing speed, seconds per character (0..1, step 0.05; 0.1 when absent (v0.8.19.48); 0 = at once). */
    typingSecondsPerCharacter?: number;
    /** v0.8.19.227: the values written in the card: its core (what it holds important and good), one a line. Changed only at the full level. */
    values?: string[];
    lineage?: {
        forkedFrom: string;
        forkedAt: string;
        sharedExperience?: boolean;
        /**
         * v0.8.13.6: the fork source's name at the fork (written by the fork itself; never edited).
         * v0.8.15.21: required; a card with lineage but without it is an error for that Character.
         */
        forkedFromName: string;
    } | null;
    /** v0.8.15.19 (B2): required on the card; a card without it is an error for that Character. */
    sex: CharacterSex;
    preCyberizationSex?: PreCyberizationSex;
    /** v0.8.10.17: the type was changed after creation (permanent): no reproductive function from then on. */
    sexChanged?: true;
    /** v0.8.13.2: when and why this Prosthetic body was cyberized (set by the cyberization itself, never edited). */
    cyberization?: CyberizationRecord;
    /** v0.8.15.169: when this Synthetic was a Prosthetic body before (set by that change, never edited; one way). */
    syntheticSince?: string;
    reproductive?: {
        stage?: "pre_menarche" | "reproductive" | "post_menopause" | "pre_spermarche" | "post_spermarche";
        femaleStage?: "pre_menarche" | "reproductive" | "post_menopause";
        maleStage?: "pre_spermarche" | "post_spermarche";
        adultPreMenarcheConfirmed?: boolean;
        menstrualCycle?: { enabled?: boolean; baselineDay1: string; cycleDays: number };
        pregnancy?: { active?: boolean; startedOn: string; durationDays?: number };
        /** v0.8.13.27: menopausal symptoms from startedOn to endsOn (inclusive; female side, reproductive / post_menopause). */
        menopause?: { enabled?: boolean; startedOn: string; endsOn: string };
        /** v0.8.13.5: when menarche / spermarche happened (recorded by the Character itself; never edited here). */
        menarcheAt?: string;
        spermarcheAt?: string;
    };
    instanceId: string;
    characterPort: number;
    characterVersion: string;
    /** v0.8.23.18 (T130): jurisdictionSwitch; the screen shows it only when true (v0.8.23.21: with jurisdictionModel). */
    features: { version: 1; reproductiveLifecycle: boolean; jurisdictionSwitch: boolean; jurisdictionModel: string | null };
    restartRequiredOnSave: true;
};

export type ModelConfig = {
    id: string;
    label: string;
    provider: ApiKeyProvider;
    apiModel: string;
    auxModel: string;
    /** Always set after modelsFile() (B8: only sakana may leave it out in models.json, meaning SAKANA_API_KEY). */
    apiKeyEnv: string;
    fallback?: string[];
    defaultCharacterModel?: boolean;
    selectable?: boolean;
    /** v0.8.15.152: a local LLM's server URL; without it the local model is not registered (not usable). */
    baseUrl?: string;
    /** v0.8.19.50: the price the pull-downs show (models-file.ts ModelPricing). */
    pricing?: ModelPricing;
};

type ModelsFile = {
    version: 1;
    disabledProviders?: ApiKeyProvider[];
    models: ModelConfig[];
    /** v0.8.15.171: the image-generation models (models-file.ts ImageModelEntry, validated by validateModels). */
    imageModels?: Array<{ id: string; label: string; provider: string; model: string; apiKeyEnv?: string; baseUrl?: string; size?: string; pricing?: ModelPricing }>; // v0.8.19.133: pricing
};

type IndependentCharacterLocalRecord = CharacterLocalRecord; // v0.8.22.21: the one shape (character-folder.ts)

type IndependentCharacterRecord = IndependentCharacterLocalRecord & {
    directory: string;
    characterVersion: string;
};

/** `folders`: the names of the Characters' folders the discovery walked (v0.8.22.1: each with or without a record that could be read). */
type Discovery = { records: IndependentCharacterRecord[]; errors: string[]; folders: string[] };

const ENV_NAME_PATTERN = /^[A-Z][A-Z0-9_]{1,79}$/u;
/** v0.8.15.19 (B7): the default env name of each API key slot (the same as the Independent Character's API_KEY_SLOT_ENVS). */
const API_KEY_SLOT_ENVS = {
    anthropic: "ANTHROPIC_API_KEY",
    deepseek: "DEEPSEEK_API_KEY", // T172
    google: "GEMINI_API_KEY",
    meta: "META_API_KEY",
    mistral: "MISTRAL_API_KEY", // T171
    moonshot: "MOONSHOT_API_KEY", // T173
    openai: "OPENAI_API_KEY",
    sakana_payg: "NAMAZU_API_KEY",
    sakana_subscription: "SAKANA_API_KEY",
    xai: "XAI_API_KEY",
    router: "ROUTER_API_KEY", // v0.8.19.219
} as const;
const PROVIDERS = new Set<ApiKeyProvider>(["anthropic", "google", "sakana", "openai", "meta", "xai", "mistral", "deepseek", "moonshot", "local", "router"]);
/** v0.8.15.152: the default name of a local LLM's optional API key (models-file.ts LOCAL_LLM_API_KEY_ENV). */
const LOCAL_LLM_API_KEY_ENV = "LOCAL_LLM_API_KEY";

/** v0.8.22.20 (R10): a Character's package.json as a shape for the one entry (its character-local.json: character-folder.ts). */
function storedCharacterVersion(value: unknown): string {
    const pkg = storedObject(value);
    if (pkg.name !== "yaori-independent-character") throw new Error("package is not a Character");
    if (typeof pkg.version !== "string" || !pkg.version.trim()) throw new Error("Character version is missing");
    return pkg.version.trim();
}
/** A Character's config/models.json, whole through the check of the program whose file it is (stored-models.ts), as it is stored. */
function storedCharacterModels(record: IndependentCharacterRecord): ModelsFile {
    return requiredStoredJson(safeCharacterPath(record, "config", "models.json"), storedModelsFile).file as unknown as ModelsFile;
}
function storedCharacterFeatures(record: IndependentCharacterRecord): StoredFeatures {
    return requiredStoredJson(safeCharacterPath(record, "config", "features.json"), storedFeatures);
}

export function independentCharactersRoot(): string {
    const envRoot = process.env.YAORI_INDEPENDENT_CHARACTERS_DIR?.trim();
    if (envRoot) return path.resolve(envRoot);
    return path.resolve(serviceSettings().paths.independentCharacters);
}

function independentCharacterRecord(directory: string): IndependentCharacterRecord {
    const localPath = path.join(directory, "character-local.json");
    const packagePath = path.join(directory, "package.json");
    // v0.8.22.20 (R10): through the one entry: a file that is not there, cannot be read or is not what a Character's is, is an
    // error that names the file
    const local = requiredStoredJson(localPath, storedLocalRecord);
    return { ...local, directory, characterVersion: requiredStoredJson(packagePath, storedCharacterVersion) };
}

/**
 * The Characters of the Characters' folder. v0.8.22.1 (discoverIndependentCharacters, 14, in units of meaning): the folders
 * (characterFolderNames), each one's record (recordOfFolder), the IDs used twice (duplicateIdErrors).
 */
export function discoverIndependentCharacters(): Discovery {
    const root = independentCharactersRoot();
    if (!existsSync(root)) return { records: [], errors: [`Characters folder was not found: ${root}`], folders: [] };
    if (!statSync(root).isDirectory()) return { records: [], errors: [`Characters folder is not a directory: ${root}`], folders: [] };
    const folders = characterFolderNames(root);
    const records: IndependentCharacterRecord[] = [];
    const errors: string[] = [];
    for (const name of folders) {
        try {
            const record = recordOfFolder(path.join(root, name));
            if (record) records.push(record);
        } catch (error) {
            errors.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    errors.push(...duplicateIdErrors(records));
    if (errors.some((item) => item.includes("duplicate "))) return { records: [], errors, folders };
    return { records, errors, folders };
}
/** A folder's record; null for a Character that waits for its first registration (the reason is thrown for one that is broken). */
function recordOfFolder(directory: string): IndependentCharacterRecord | null {
    if (lstatSync(directory).isSymbolicLink()) throw new Error("symbolic-link Character folders are not allowed");
    // v0.8.10.0: a Character added from Akane Chat creates its own card on first start; until then it is
    // waiting for first registration, not broken.
    if (existsSync(path.join(directory, "character-provision.json"))) return null;
    return independentCharacterRecord(directory);
}
/** An instance ID or a Character ID that a second record uses. */
function duplicateIdErrors(records: IndependentCharacterRecord[]): string[] {
    const errors: string[] = [];
    const instanceIds = new Set<string>();
    const characterIds = new Set<string>();
    for (const record of records) {
        if (instanceIds.has(record.instanceId)) errors.push(`${record.instanceId}: duplicate instanceId`);
        if (characterIds.has(record.characterId)) errors.push(`${record.characterId}: duplicate characterId`);
        instanceIds.add(record.instanceId);
        characterIds.add(record.characterId);
    }
    return errors;
}

function recordForCharacter(characterId: string): IndependentCharacterRecord {
    const discovery = discoverIndependentCharacters();
    const record = discovery.records.find((item) => item.characterId === characterId);
    if (!record) {
        const detail = discovery.errors.length ? ` (${discovery.errors.join("; ")})` : "";
        throw new Error(`Character ${characterId} was not found${detail}.`);
    }
    return record;
}


const activeEditSessions = new Map<string, { sessionId: string; ownership: CharacterOwnershipHandle; usedAt: number }>();
/**
 * v0.8.19.202: an edit session whose page is gone is given up. The page tells the session it is still there once a minute
 * while its editor is open (PUT .../edit-session), and every request of the session counts too; a session silent for this
 * long (a browser that was ended, a tab whose last request was lost) no longer keeps the Character's folder, and the next
 * opening of its editor takes it. A page in the background still beats once a minute, so the time is several beats long.
 */
export const EDIT_SESSION_SILENT_MS = 5 * 60_000;

/** T175: `characterVersion` is its package.json's (the memory settling gives it to the program it starts there). */
export type ProcessTarget = { characterId: string; instanceId: string; directory: string; port: number; characterVersion: string };
function processTargetOf(record: IndependentCharacterRecord): ProcessTarget {
    return { characterId: record.characterId, instanceId: record.instanceId, directory: record.directory, port: characterPort(record.directory, record.port), characterVersion: record.characterVersion };
}
/** v0.8.10.5: what [Turn into a book] / [Wake up] need to reach a Character's own process. */
export function processTargetFor(characterId: string): ProcessTarget {
    return processTargetOf(recordForCharacter(characterId));
}
/**
 * v0.8.16.7 (an outside review: the list's states read every Character's folder once per Character, N times the whole
 * discovery): the targets of every Character from one discovery, by character id (a Character the discovery does not list
 * is absent; its state is then "stopped", as when its target could not be read).
 */
export function processTargets(): Map<string, ProcessTarget> {
    const targets = new Map<string, ProcessTarget>();
    for (const record of discoverIndependentCharacters().records) targets.set(record.characterId, processTargetOf(record));
    return targets;
}
/**
 * v0.8.15.21: the Character's type from its card, for how it is stopped (book / maintenance). A card that cannot be read
 * is that card's error (before, it was silently treated as a human).
 */
export function characterSexFor(characterId: string): string {
    return characterFromRecord(recordForCharacter(characterId)).sex;
}
/** v0.8.19.222: a session that fell silent is not "being edited" (it is given up here, as editSessionHeld does). */
export function characterBeingEdited(characterId: string): boolean { return editSessionHeld(characterId); }
/** v0.8.13.10: the Character's name (its card), for a message added as the Character itself. v0.8.15.21: a card that
 * cannot be read is its error (before, the ID was used silently). */
export function characterNameFor(characterId: string): string {
    return characterFromRecord(recordForCharacter(characterId)).name;
}

export { CharacterOwnershipConflictError };

/** v0.8.19.202: whether a page still holds the Character's edit session; a session that fell silent is given up here. */
export function editSessionHeld(characterId: string, now = Date.now()): boolean {
    const held = activeEditSessions.get(characterId);
    if (!held) return false;
    if (now - held.usedAt < EDIT_SESSION_SILENT_MS) return true;
    activeEditSessions.delete(characterId);
    releaseCharacterOwnership(held.ownership);
    return false;
}
export function beginCharacterEdit(characterId: string): { characterId: string; sessionId: string; ownerPid: number } {
    if (editSessionHeld(characterId)) {
        throw new CharacterOwnershipConflictError([String(process.pid)]);
    }
    const record = recordForCharacter(characterId);
    const ownership = acquireCharacterOwnership(record.directory, {
        role: "heavens-door",
        instanceId: record.instanceId,
        characterId: record.characterId,
    });
    const sessionId = randomUUID();
    activeEditSessions.set(characterId, { sessionId, ownership, usedAt: Date.now() });
    watchEditSilence(characterId, sessionId, Date.now() + EDIT_SESSION_SILENT_MS);
    return { characterId, sessionId, ownerPid: process.pid };
}

/**
 * v0.8.19.222 (memory-leak review of 0.8.19.221, item 2): a silent session is given up when its time is out, not only when the
 * same Character's editor is opened again. Before, a tab closed without its end (DELETE) kept the Character's ownership lock and
 * its file handles, and the Character showed "being edited", until that Character was edited again. One timer per session: it
 * looks again at the session's last use, and ends with the session.
 */
function watchEditSilence(characterId: string, sessionId: string, at: number): void {
    const timer: NodeJS.Timeout = setTimeout(() => {
        const held = activeEditSessions.get(characterId);
        if (held?.sessionId !== sessionId) return;
        if (editSessionHeld(characterId)) watchEditSilence(characterId, sessionId, held.usedAt + EDIT_SESSION_SILENT_MS);
    }, Math.max(0, at - Date.now()));
    timer.unref?.();
}

export function assertCharacterEditSession(characterId: string, sessionId: string): void {
    const active = activeEditSessions.get(characterId);
    if (!active || active.sessionId !== sessionId) throw new Error("A valid Heaven's Door edit session is required.");
    active.usedAt = Date.now(); // v0.8.19.202: the session is in use
}

export function endCharacterEdit(characterId: string, sessionId: string): { ok: true; characterId: string } {
    assertCharacterEditSession(characterId, sessionId);
    const active = activeEditSessions.get(characterId)!;
    activeEditSessions.delete(characterId);
    releaseCharacterOwnership(active.ownership);
    return { ok: true, characterId };
}

export function releaseAllCharacterEdits(): void {
    for (const [characterId, active] of activeEditSessions) {
        activeEditSessions.delete(characterId);
        releaseCharacterOwnership(active.ownership);
    }
}

function safeCharacterPath(record: IndependentCharacterRecord, ...parts: string[]): string {
    const resolved = path.resolve(record.directory, ...parts);
    const root = path.resolve(record.directory);
    if (resolved !== root && !resolved.startsWith(root + path.sep)) throw new Error("Invalid Character path.");
    return resolved;
}

/** v0.8.15.19 (B4): the card is data/characters/<characterId>.png and nothing else (no scan of other PNGs). v0.8.22.73: the one place of it. */
function characterCardFile(record: IndependentCharacterRecord): { characterDir: string; cardFile: string; filePath: string } {
    const cardFile = `${record.characterId}.png`;
    return { characterDir: safeCharacterPath(record, "data", "characters"), cardFile, filePath: safeCharacterPath(record, "data", "characters", cardFile) };
}

function characterCard(record: IndependentCharacterRecord): { filePath: string; cardFile: string; card: ReturnType<typeof loadCharacterCardFromPng> } {
    const { characterDir, cardFile, filePath } = characterCardFile(record);
    if (!existsSync(characterDir) || !statSync(characterDir).isDirectory()) {
        throw new Error(`Character ${record.instanceId} has no data/characters directory.`);
    }
    if (!existsSync(filePath)) throw new Error(`Character ${record.instanceId} has no card data/characters/${cardFile}.`);
    const card = loadCharacterCardFromPng(filePath);
    if (card.yaoriConfig?.id !== record.characterId) {
        throw new Error(`Character ${record.instanceId} card data/characters/${cardFile} is not the card of ${record.characterId}.`);
    }
    if (card.yaoriConfig.enabled === false) throw new Error(`Character ${record.instanceId} card data/characters/${cardFile} is disabled.`);
    return { filePath, cardFile, card };
}

function featureConfig(record: IndependentCharacterRecord): CharacterConfig["features"] {
    return featuresOf(storedCharacterFeatures(record));
}
/** v0.8.23.21 (out of featureConfig): the switches the settings carry, of features.json as it was read. */
function featuresOf(stored: StoredFeatures): CharacterConfig["features"] {
    return { version: 1, reproductiveLifecycle: stored.reproductiveLifecycle, jurisdictionSwitch: stored.jurisdictionSwitch, jurisdictionModel: stored.jurisdictionModel };
}

function modelsFile(record: IndependentCharacterRecord): ModelsFile {
    const raw = storedCharacterModels(record);
    // v0.8.18.11 (custom AI models given to every Character): the ones waiting for its next start are offered as
    // the Character will have them (custom-models.ts). v0.8.22.20 (R10): a request that is there and cannot be read, or is
    // no request of this version, is this Character's error naming the file (it was left out).
    const change = storedJson(safeCharacterPath(record, PENDING_CUSTOM_MODELS_FILE), parsePendingCustomModels);
    if (change) {
        const added = new Set(change.add.map((entry) => entry.id));
        raw.models = [...raw.models.filter((model) => !change.remove.includes(model.id) && !added.has(model.id)), ...change.add as unknown as ModelsFile["models"]];
        raw.models = withRetiredModels(raw.models as unknown as Array<Record<string, unknown>>, change.retire) as unknown as ModelsFile["models"]; // T191: retired ones unselectable, successors in the fallbacks
    }
    const disabledProviders = Array.isArray(raw.disabledProviders) ? raw.disabledProviders.filter((item) => PROVIDERS.has(item)) : [];
    const models = raw.models.map((model) => checkedModelEntry(model, record.instanceId)); // T132 (T54): split out
    // v0.8.15.171: the image-generation models, checked as the Character checks them (models-file.ts); a mistake is this Character's error.
    let imageModels: ModelsFile["imageModels"];
    if (raw.imageModels !== undefined) {
        try { imageModels = validateImageModels(raw.imageModels); }
        catch (error) { throw new Error(`Character ${record.instanceId} ${error instanceof Error ? error.message : String(error)}`); }
    }
    // v0.8.18.8 ("Image model local-z-image-turbo does not exist in this Character's models.json imageModels."):
    // Heaven's Door edits a Character that is a book, so a local image server added in [Detailed settings] is a request the Character
    // applies at its next start (character-image-models.ts; before it reads its card). Until 0.8.18.7 the card's image model
    // and [Draw a test picture] were checked against models.json without that request, so the server just added could not be chosen.
    // The image models are now the ones the Character will have at its next start: the cloud ones of models.json and the local
    // ones of the request (it replaces the local ones, as config.ts applyPendingImageModels does), else those of models.json.
    // v0.8.22.20 (R10): the request through the one entry (unreadable was "none waits")
    const pending = storedJson(safeCharacterPath(record, PENDING_IMAGE_MODELS_FILE), parsePendingImageModels);
    if (pending) {
        const next = imageEntriesWithChange(imageModels ?? [], pending) as typeof imageModels & object; // v0.8.19.14: the cloud sizes and the reference strength too
        try { imageModels = next.length ? validateImageModels(next) : undefined; }
        catch (error) { throw new Error(`Character ${record.instanceId} ${error instanceof Error ? error.message : String(error)}`); }
    }
    return { version: 1, disabledProviders, models, ...(imageModels ? { imageModels } : {}) };
}

function parseEnv(text: string): Record<string, string> {
    const env: Record<string, string> = {};
    for (const rawLine of text.replaceAll("\r\n", "\n").split("\n")) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/u.exec(line);
        if (!match) continue;
        let value = match[2] ?? "";
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
            value = value.slice(1, -1);
        }
        env[match[1]!] = value.replaceAll('\\"', '"').replaceAll("\\\\", "\\");
    }
    return env;
}

function characterEnv(record: IndependentCharacterRecord): Record<string, string> {
    const envPath = safeCharacterPath(record, ".env");
    const text = storedText(envPath); // v0.8.22.22 (R10): through the one entry; no values only when there is no .env
    return text === null ? {} : parseEnv(text);
}
/** v0.8.18.10: the Character's folder and its own .env (its venue settings: character-venues.ts). */
export function characterFolderAndEnv(characterId: string): { directory: string; env: Record<string, string> } {
    const record = recordForCharacter(characterId);
    return { directory: record.directory, env: characterEnv(record) };
}

/**
 * Names defined in Heaven's Door's own .env (loaded by start.cmd via --env-file). A Character started by Heaven's
 * Door does not receive them (console-windows.ts removes them from the started process's environment), and a
 * Character started by anything else never had them, so they must not make a model look usable for a Character.
 * Only the Character's own .env and the rest of the inherited environment count.
 */
let heavensDoorEnvNames: ReadonlySet<string> | null = null;
function heavensDoorOwnEnvNames(): ReadonlySet<string> {
    if (!heavensDoorEnvNames) heavensDoorEnvNames = starterOwnEnvNames();
    return heavensDoorEnvNames;
}

function characterVisibleEnvValue(characterEnvValues: Record<string, string>, name: string): string | undefined {
    if (Object.hasOwn(characterEnvValues, name)) return characterEnvValues[name];
    return heavensDoorOwnEnvNames().has(name) ? undefined : process.env[name];
}

function usableApiKey(value: string | undefined): boolean {
    const trimmed = value?.trim() ?? "";
    // v0.8.15.19 (B12): only empty and PASTE_KEY_HERE count as no key (the one rule everywhere).
    return Boolean(trimmed && trimmed !== "PASTE_KEY_HERE");
}

function normalizedCharacterPrefix(characterId: string): string {
    return characterId.trim().toUpperCase().replaceAll("-", "_");
}

/**
 * v0.8.15.19 (B7): the default env name (DEF) of the API key slot of a model with key name `apiKeyEnv` (ENV). For
 * sakana the slot is decided by apiKeyEnv: NAMAZU_API_KEY is pay-as-you-go, anything else the subscription, so a
 * pay-as-you-go model never falls to the subscription key. v0.8.22.61 (several OpenAI-compatible routers: a router's model's
 * DEF is its own router's key): the one rule, new-character-settings.ts's (this file had a copy of it).
 */
export { apiKeySlotDefaultEnv };

/**
 * v0.8.15.19 (B7, the only specification of the order, the same as the Independent Character's api-keys.ts):
 * 1. <ID>_ENV  2. ENV  3. <ID>_DEF  4. DEF (duplicates skipped; <ID> = the Character ID upper-cased, '-' -> '_').
 */
export function characterApiKeyEnvNames(characterId: string, apiKeyEnv: string, defaultEnv: string): string[] {
    const prefix = normalizedCharacterPrefix(characterId);
    return [...new Set([`${prefix}_${apiKeyEnv}`, apiKeyEnv, `${prefix}_${defaultEnv}`, defaultEnv])];
}

function apiKeyConfigured(record: IndependentCharacterRecord, provider: ApiKeyProvider, apiKeyEnv: string): boolean {
    const env = characterEnv(record);
    return characterApiKeyEnvNames(record.characterId, apiKeyEnv, apiKeySlotDefaultEnv(provider, apiKeyEnv))
        .some((name) => usableApiKey(characterVisibleEnvValue(env, name)));
}

function modelApiKeyConfigured(record: IndependentCharacterRecord, model: ModelConfig): boolean {
    return apiKeyConfigured(record, model.provider, model.apiKeyEnv);
}

/**
 * v0.8.15.176 (character-image-model.ts, the test picture): the API key an image model of `provider` would use for this
 * Character — the first usable value by the one order (<ID>_ENV, ENV, <ID>_DEF, DEF; the Character's .env, then the
 * environment without Heaven's Door's own names) — or undefined. A local image server's key is optional (its apiKeyEnv as given).
 */
export function characterImageModelApiKey(characterId: string, provider: string, apiKeyEnv: string): string | undefined {
    const record = recordForCharacter(characterId);
    const env = characterEnv(record);
    const names = provider === "local" ? [apiKeyEnv] : characterApiKeyEnvNames(record.characterId, apiKeyEnv, apiKeySlotDefaultEnv(provider as ApiKeyProvider, apiKeyEnv));
    for (const name of names) { const value = characterVisibleEnvValue(env, name); if (usableApiKey(value)) return value!.trim(); }
    return undefined;
}
/** v0.8.15.176: the Character's card as its settings (the editor's shape). */
export function readCharacterConfig(characterId: string): CharacterConfig {
    return characterFromRecord(recordForCharacter(characterId));
}
/** v0.8.15.176: the Character's models.json, validated. */
export function characterModelsFile(characterId: string): ModelsFile {
    return modelsFile(recordForCharacter(characterId));
}

/** v0.8.19.133 (the image models' prices in the Details): an entry's price, when it has one. */
function pricedOf(entry: { pricing?: ModelPricing }): { pricing?: ModelPricing } { return entry.pricing ? { pricing: entry.pricing } : {}; }
export function characterModelOptions(characterId: string, preferredProvider = "", read?: { record: IndependentCharacterRecord; file: ModelsFile }) {
    // T132 (R16): a caller that has read the Character's folder and its models.json gives them (they are not read again)
    const record = read ? read.record : recordForCharacter(characterId);
    const file = read ? read.file : modelsFile(record);
    const disabled = new Set(file.disabledProviders ?? []);
    // v0.8.10.15: usable now = provider not disabled and an API key configured (the rule that offers a model for selection).
    // v0.8.15.152: a local LLM needs no key, only its server URL (models-file.ts usableModelRoutes).
    const registered = (model: ModelConfig) => localModelRegistered(model); // and a router's model, which needs its URL as well
    const usable = new Set(file.models.filter((model) => !disabled.has(model.provider) && registered(model) && (model.provider === "local" || modelApiKeyConfigured(record, model))).map((model) => model.id));
    const byId = new Map(file.models.map((model) => [model.id, model]));
    /** The model then its own fallback list (one level, as the Character's router uses it), usable ones only. v0.8.15.12: repeats kept. */
    const route = (modelId: string) => {
        const model = byId.get(modelId);
        const fallback = Array.isArray(model?.fallback) ? model.fallback.map(String) : [];
        return model ? [model.id, ...fallback].filter((id) => usable.has(id)) : [];
    };
    // v0.8.18.5 (only the AI models set up in Akane Chat's [API keys / local LLM settings] in the AI model lists): a local
    // LLM is offered once its server URL is set, as any other model only with its key (v0.8.15.152 offered every local LLM, its
    // URL to be entered in [Detailed settings]). A Character whose own model is not offered is told so by the editor, as before.
    // v0.8.18.13: in the order of models.json, a custom AI model after its base (models-file.ts inPullDownOrder)
    const models = inPullDownOrder(file.models)
        .filter((model) => model.selectable !== false)
        .filter((model) => usable.has(model.id))
        .map((model) => ({
            id: model.id,
            label: shownModelLabel(model), // v0.8.19.31: a local model as "(local:<address>)"
            provider: model.provider,
            ...(model.provider === "local" ? { registered: registered(model) } : {}),
            apiKeyEnv: model.apiKeyEnv,
            ...(model.pricing ? { pricing: model.pricing } : {}), // v0.8.19.50: the price the pull-down shows
            // v0.8.15.19 (B7): DEF of the four-step order; the editor (public/app.js) builds the names shown from it.
            apiKeyDefaultEnv: apiKeySlotDefaultEnv(model.provider, model.apiKeyEnv),
            defaultCharacterModel: model.defaultCharacterModel === true,
            route: route(model.id),
            auxModel: model.auxModel,
            auxRoute: route(model.auxModel),
            ...webSearchLimitOffer(model.provider), // T210: the editor offers the searches of one utterance for it
        }));
    const routeModels = file.models.map((model) => ({ id: model.id, label: shownModelLabel(model) /* v0.8.19.31 */, provider: model.provider, apiKeyEnv: model.apiKeyEnv }));
    // v0.8.15.171: the image-generation models (models.json imageModels) the editor offers; the card's choice is one of them or none.
    // v0.8.15.174 (as the other AI models, one whose API key is not set is left out of the list): a cloud image model
    // is offered only with its provider not off and its key set in this Character's .env; a local image server once it has its URL.
    const imageUsable = (entry: NonNullable<ModelsFile["imageModels"]>[number]): boolean => entry.provider === "local"
        ? typeof entry.baseUrl === "string" && entry.baseUrl.trim() !== ""
        : !disabled.has(entry.provider as ApiKeyProvider) && apiKeyConfigured(record, entry.provider as ApiKeyProvider, entry.apiKeyEnv ?? "");
    const imageModels = (file.imageModels ?? []).filter(imageUsable).map((entry) => ({ id: entry.id, label: entry.provider === "local" ? localModelLabel(entry.label, entry.baseUrl) : entry.label /* v0.8.19.31 */, provider: entry.provider, model: entry.model, size: entry.size, ...(entry.apiKeyEnv ? { apiKeyEnv: entry.apiKeyEnv } : {}), ...pricedOf(entry) }));
    return { models, imageModels, defaultModelId: chooseDefaultCharacterModelId(models.filter((model) => model.registered !== false), preferredProvider, settingsDefaultModel(record.directory).trim() /* T339: the settings' default AI model first, as the running Character answers */), routeModels, embedding: characterEmbeddingSummary(record, disabled) };
}

/**
 * v0.8.15.18: the Embedding model the Character uses, always shown in the editor
 * (embedding-summary.ts; the same rule as the Character): its models.json settings and its recorded choice.
 */
/**
 * v0.8.15.139 (DEVELOPMENT-HANDOVER "Embedding model"): whether an Embedding model of the list can be
 * used by this Character now (OpenAI / Google Gemini: its API key, its provider not off; a local LLM: registered;
 * v0.8.22.45: a router's: the key its entry names, the router's).
 */
function embeddingUsableFor(record: IndependentCharacterRecord, disabled: ReadonlySet<string>): EmbeddingUsable {
    return (entry) => serverEmbedding(entry) ? serverEmbeddingRegistered(entry) // v0.8.15.143: a local LLM or a sparse server
        // v0.8.22.45: a company's or the router's (one that is no server of the user's): its provider is one a key is kept for
        : !disabled.has(entry.provider) && apiKeyConfigured(record, entry.provider as ApiKeyProvider, entry.apiKeyEnv ?? (entry.provider === "openai" ? "OPENAI_API_KEY" : "GEMINI_API_KEY"));
}
/** The Embedding models of the Character's AI model, as the Character shows them (embedding-summary.ts). */
function characterEmbeddingSummary(record: IndependentCharacterRecord, disabled: ReadonlySet<string>,
    raw: unknown = storedCharacterModels(record)): EmbeddingSummary[] {
    // v0.8.20.1: a models.json that does not pass the startup check is an error, not "no Embedding models".
    const models = validateModels(structuredClone(raw) as ModelsFile);
    // v0.8.22.73 (R10): no card file yet (a Character being made) has no Embedding models; a card that cannot be read is its error
    if (!existsSync(characterCardFile(record).filePath)) return [];
    return embeddingSummaryFor(models, characterFromRecord(record).model, embeddingUsableFor(record, disabled));
}

/**
 * v0.8.15.137 (the AI model details of HD and GE get the Embedding model too): for [Detailed settings]'s Embedding models — the
 * Character's models.json (read once, v0.8.15.138 E137-01) and which Embedding models it can use now.
 */
export function characterEmbeddingStatus(characterId: string): { directory: string; models: unknown; usable: EmbeddingUsable } {
    const record = recordForCharacter(characterId);
    const raw = storedCharacterModels(record) as { disabledProviders?: unknown };
    const disabled = new Set<string>(Array.isArray(raw.disabledProviders) ? raw.disabledProviders.filter((item): item is string => typeof item === "string" && PROVIDERS.has(item as ApiKeyProvider)) : []);
    return { directory: processTargetFor(characterId).directory, models: raw, usable: embeddingUsableFor(record, disabled) };
}

const HUMAN_SEXES = new Set<CharacterSex>(["male", "female", "diverse"]);
function isHumanSex(sex: CharacterSex | undefined): boolean { return sex !== undefined && HUMAN_SEXES.has(sex); }

function normalizePreCyberizationSex(value: unknown): PreCyberizationSex | undefined {
    if (value === undefined || value === null || value === "") return undefined;
    if (!["male", "female", "diverse"].includes(String(value))) throw new Error("preCyberizationSex is invalid.");
    return value as PreCyberizationSex;
}

/**
 * v0.8.15.21: one rule with the Character (config.ts): a lineage names its source by forkedFromName; a card with
 * lineage but without it is an error for this Character (the page never shows the source's id in its place).
 * (v0.8.19.227: from characterFromRecord, complexity rule B.)
 */
function checkLineageOfCard(raw: CharacterCardYaoriConfig, record: IndependentCharacterRecord, cardFile: string): void {
    if (!raw.lineage) return;
    const forkedFromName = (raw.lineage as { forkedFromName?: unknown }).forkedFromName;
    if (typeof forkedFromName !== "string" || !forkedFromName.trim()) {
        throw new Error(`Character ${record.characterId} card data/characters/${cardFile} has no lineage.forkedFromName (the name of fork source ${raw.lineage.forkedFrom}).`);
    }
}

/** v0.8.19.227 (from characterFromRecord, complexity rule B): the body's history on the card, checked against the type. */
function bodyHistoryOfCard(raw: CharacterCardYaoriConfig, sex: CharacterSex): { preCyberizationSex: PreCyberizationSex | undefined; cyberization: ReturnType<typeof normalizeCyberizationRecord>; syntheticSince: ReturnType<typeof normalizeSyntheticSince> } {
    const preCyberizationSex = normalizePreCyberizationSex(raw.preCyberizationSex);
    const cyberization = normalizeCyberizationRecord(raw.cyberization);
    const syntheticSince = normalizeSyntheticSince(raw.syntheticSince);
    if (syntheticSince && sex !== "synthetic") throw new Error("syntheticSince is only valid for a Synthetic.");
    // v0.8.15.169: a Synthetic that was a Prosthetic keeps the cyberization as its history.
    if (cyberization && sex !== "prosthetic" && !(sex === "synthetic" && syntheticSince)) throw new Error("cyberization is only valid for a prosthetic body (or a Synthetic that was one).");
    if (preCyberizationSex && sex !== "prosthetic" && !(sex === "synthetic" && syntheticSince)) throw new Error("preCyberizationSex is only valid for a prosthetic body (or a Synthetic that was one).");
    return { preCyberizationSex, cyberization, syntheticSince };
}

/** v0.8.19.227 (from characterFromRecord, complexity rule B): the card's cognition, switches, typing speed and values as the editor has them. */
function cardSwitchesOf(raw: CharacterCardYaoriConfig, cardFile: string, sex: CharacterType): Partial<CharacterConfig> {
    // v0.8.22.72 (R10): the card's cognition is checked as the Character checks it (cognition.ts): a field of another version is
    // an error naming it, not a setting shown at its default and dropped by the next save. v0.8.22.73: its values too, by the
    // Character's own rules (normalizeCognitionOverrides, strict: such as Long-term Memory needing Recent Episodic Memory).
    if (raw.cognition !== undefined) {
        assertKnownCognitionFields(raw.cognition, `data/characters/${cardFile} extensions.yaori.cognition`);
        normalizeCognitionOverrides(sex, raw.cognition, true);
    }
    return {
        ...(raw.cognition ? { cognition: structuredClone(raw.cognition) } : {}),
        ...(raw.webSearch === undefined ? {} : { webSearch: raw.webSearch }),
        ...(raw.cardSystemPrompt === true ? { cardSystemPrompt: true } : {}),
        ...(raw.cardPostHistoryInstructions === true ? { cardPostHistoryInstructions: true } : {}),
        ...(raw.activeContextHover === true ? { activeContextHover: true } : {}),
        ...(raw.cardGreetingChoice === true ? { cardGreetingChoice: true } : {}), // T280
        ...modelFollowsDefaultOf(raw, cardFile),
        ...(typeof raw.typingSecondsPerCharacter === "number" ? { typingSecondsPerCharacter: normalizeTypingSecondsPerCharacter(raw.typingSecondsPerCharacter) } : {}),
        ...valuesField(raw.values),
    };
}

/** T339: the card's switch "the AI model follows the default AI model of the settings": on only when true; a value that is not a boolean is the card's error, as the Character reads it. */
function modelFollowsDefaultOf(raw: CharacterCardYaoriConfig, cardFile: string): Pick<CharacterConfig, "modelFollowsDefault"> {
    if (raw.modelFollowsDefault !== undefined && typeof raw.modelFollowsDefault !== "boolean") throw new Error(`data/characters/${cardFile} extensions.yaori.modelFollowsDefault must be a boolean.`);
    return raw.modelFollowsDefault ? { modelFollowsDefault: true } : {};
}

/**
 * The AI model that waits for a stopped Character's next start, or null (none waits, or its models.json does not have it: the
 * Character leaves such a request out). The Character is shown with it, as it will start; a save of the settings writes the AI
 * model of the screen into the card and ends the request (updateCharacter): what was chosen last is what it starts with.
 */
function waitingModel(record: IndependentCharacterRecord): string | null {
    const request = storedJson(safeCharacterPath(record, PENDING_MODEL_FILE), parsePendingModel);
    if (!request) return null;
    const model = request.model.trim();
    return modelsFile(record).models.some((item) => item.id === model) ? model : null;
}
function characterFromRecord(record: IndependentCharacterRecord): CharacterConfig {
    const { cardFile, card } = characterCard(record);
    const raw = card.yaoriConfig;
    if (!raw) throw new Error(`Character ${record.characterId} card has no data.extensions.yaori configuration.`);
    // v0.8.15.19 (B2): a card without sex is an error for this Character (no male / female / diverse default; a type
    // that is not set is written as "unspecified"). listCharacters() shows it as this Character's error.
    // The card is JSON written by hand or by other programs, so an empty string is checked too.
    // v0.8.15.26: the one check of the type (cognition.ts), for a missing type and any other value alike.
    const sex = characterType(raw.sex, `Character ${record.characterId} card data/characters/${cardFile}`);
    checkLineageOfCard(raw, record, cardFile);
    const { preCyberizationSex, cyberization, syntheticSince } = bodyHistoryOfCard(raw, sex);
    return {
        id: record.characterId,
        name: card.name,
        cardFile,
        birthDate: String(raw.birthDate ?? ""),
        model: waitingModel(record) ?? String(raw.model ?? ""),
        ...cardSwitchesOf(raw, cardFile, sex),
        ...(raw.lineage ? { lineage: structuredClone(raw.lineage) } : {}),
        sex,
        ...(preCyberizationSex ? { preCyberizationSex } : {}),
        ...(raw.sexChanged === true ? { sexChanged: true as const } : {}),
        ...(cyberization ? { cyberization } : {}),
        ...(syntheticSince ? { syntheticSince } : {}),
        ...(raw.reproductive ? { reproductive: structuredClone(raw.reproductive) as CharacterConfig["reproductive"] } : {}),
        instanceId: record.instanceId,
        characterPort: record.port,
        characterVersion: record.characterVersion,
        features: featureConfig(record),
        restartRequiredOnSave: true,
    };
}

/** What could not be read of a Character, as the list says it: under its instance ID. */
function recordError(record: IndependentCharacterRecord, error: unknown): string {
    return `${record.instanceId}: ${error instanceof Error ? error.message : String(error)}`;
}
/** The Characters whose cards could be read, each with its record, and what could not be read (the discovery's errors first). */
function readCharacters(discovery: Discovery): { read: Array<{ record: IndependentCharacterRecord; character: CharacterConfig }>; errors: string[] } {
    const read: Array<{ record: IndependentCharacterRecord; character: CharacterConfig }> = [];
    const errors = [...discovery.errors];
    for (const record of discovery.records) {
        try { read.push({ record, character: characterFromRecord(record) }); }
        catch (error) { errors.push(recordError(record, error)); }
    }
    return { read, errors };
}

/**
 * v0.8.22.1 ("Recent errors" is read by Heaven's Door itself): every Character's folder, for reading its log. A folder whose
 * Character cannot be read (no record, a card that cannot be read) is listed all the same, under its folder's name: its log is
 * what the user opens this window for. What cannot be read of it is said where it always was (readCharacters' errors, which
 * listCharacters shows on Heaven's Door's page, and the Character's own log); nothing is decided here from such a card.
 */
export function characterLogFolders(): Array<{ instanceId: string; characterName?: string; dir: string }> {
    const root = independentCharactersRoot();
    const discovery = discoverIndependentCharacters(); // the one walk of the Characters' folder: its folders, and the records that could be read
    const names = new Map(readCharacters(discovery).read.map(({ record, character }) => [path.basename(record.directory), character.name]));
    return discovery.folders.map((folder) => ({ instanceId: folder, ...(names.has(folder) ? { characterName: names.get(folder) } : {}), dir: path.join(root, folder) }));
}

export function listCharacters(): { characters: CharacterConfig[]; runtimeErrors: string[]; independentCharacterRoot: string } {
    const { read, errors } = readCharacters(discoverIndependentCharacters());
    const characters = read.map((item) => item.character);
    return {
        characters: characters.sort((a, b) => a.characterPort - b.characterPort || a.id.localeCompare(b.id, "en")),
        runtimeErrors: errors,
        independentCharacterRoot: independentCharactersRoot(),
    };
}

/**
 * v0.8.22.20 (R10): with what could not be read. A Character whose models.json (or a request waiting over it) cannot be read
 * gives no models here, and its error is said with the others of the list (it was passed over as "reported through
 * listCharacters()", which does not read that file).
 */
export function adminModelCatalog(): { models: Array<{ id: string; label: string; provider: ApiKeyProvider; apiKeyEnv: string; apiKeyDefaultEnv: string; defaultCharacterModel: boolean }>; errors: string[] } {
    const errors: string[] = [];
    const discovery = discoverIndependentCharacters();
    const byId = new Map<string, { id: string; label: string; provider: ApiKeyProvider; apiKeyEnv: string; apiKeyDefaultEnv: string; defaultCharacterModel: boolean }>();
    for (const record of discovery.records) {
        try {
            for (const model of modelsFile(record).models) {
                if (!byId.has(model.id)) byId.set(model.id, {
                    id: model.id,
                    label: model.label,
                    provider: model.provider,
                    apiKeyEnv: model.apiKeyEnv,
                    apiKeyDefaultEnv: apiKeySlotDefaultEnv(model.provider, model.apiKeyEnv),
                    defaultCharacterModel: model.defaultCharacterModel === true,
                });
            }
        } catch (error) { errors.push(recordError(record, error)); }
    }
    return { models: [...byId.values()], errors };
}

function validDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year!, month! - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month! - 1 && date.getUTCDate() === day;
}

/**
 * v0.8.13.5: the USER's forward change of a stage here is menarche / spermarche at the save time (never a client value):
 * pre_menarche -> reproductive records menarcheAt (and starts a 28-day cycle, day 1 = that local date, when the save sets
 * none); pre_spermarche -> post_spermarche records spermarcheAt. A side past the event never goes back, and
 * pre_menarche -> post_menopause is refused (puberty-rules.ts, the same rule as the Independent Character).
 */
function withPubertyTransition(sex: CharacterSex | undefined, stored: CharacterConfig["reproductive"], result: CharacterConfig["reproductive"], now: Date): CharacterConfig["reproductive"] {
    const { startedCycle, ...records } = manualPubertyTransition(sex, stored, result, now, heavensDoorTimeZone()); // T330: the zone of all chats
    if (startedCycle) assertZoneToldForSavedDate(); // its first day is a date that is saved
    if (!result && !records.menarcheAt && !records.spermarcheAt) return result;
    const { menarcheAt: _m, spermarcheAt: _s, ...rest } = result ?? {};
    return { ...rest, ...(startedCycle ? { menstrualCycle: startedCycle } : {}), ...records };
}

type ReproductiveSettings = NonNullable<CharacterConfig["reproductive"]>;

/** v0.8.19.206: a cycle of the settings, checked (the baseline date, 15 to 90 days). */
function checkedCycle(cycle: NonNullable<ReproductiveSettings["menstrualCycle"]>): NonNullable<ReproductiveSettings["menstrualCycle"]> {
    const baselineDay1 = String(cycle.baselineDay1 ?? "").trim();
    const cycleDays = Number(cycle.cycleDays);
    if (!validDate(baselineDay1)) throw new Error("Cycle baseline date is invalid.");
    if (!Number.isInteger(cycleDays) || cycleDays < 15 || cycleDays > 90) throw new Error("Cycle days must be 15 to 90.");
    return { enabled: cycle.enabled !== false, baselineDay1, cycleDays };
}
/** v0.8.19.206: a pregnancy of the settings, checked (the start date, 1 to 500 days; 280 when no duration is given). */
function checkedPregnancy(pregnancy: NonNullable<ReproductiveSettings["pregnancy"]>): NonNullable<ReproductiveSettings["pregnancy"]> {
    const startedOn = String(pregnancy.startedOn ?? "").trim();
    const durationDays = pregnancy.durationDays === undefined ? 280 : Number(pregnancy.durationDays);
    if (!validDate(startedOn)) throw new Error("Pregnancy start date is invalid.");
    if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 500) throw new Error("Pregnancy duration must be 1 to 500 days.");
    return { active: pregnancy.active === true, startedOn, durationDays };
}
/** v0.8.19.206: the menopausal symptoms of the settings, checked (the two dates, the end not before the start). */
function checkedMenopause(menopause: NonNullable<ReproductiveSettings["menopause"]>): NonNullable<ReproductiveSettings["menopause"]> {
    const startedOn = String(menopause.startedOn ?? "").trim();
    const endsOn = String(menopause.endsOn ?? "").trim();
    if (!validDate(startedOn)) throw new Error("Menopause start date is invalid.");
    if (!validDate(endsOn)) throw new Error("Menopause end date is invalid.");
    if (endsOn < startedOn) throw new Error("Menopause end date must not be before its start date.");
    return { enabled: menopause.enabled !== false, startedOn, endsOn };
}
/** v0.8.19.206: an artificial body (Prosthetic, Synthetic): a cycle only. */
function artificialReproductive(input: ReproductiveSettings): CharacterConfig["reproductive"] {
    if (input.pregnancy || input.menopause || input.stage || input.femaleStage || input.maleStage || input.adultPreMenarcheConfirmed !== undefined) {
        throw new Error("Artificial bodies support cycle settings only.");
    }
    if (!input.menstrualCycle) return undefined;
    return { menstrualCycle: checkedCycle(input.menstrualCycle) };
}
/** v0.8.19.206: a male Character: its stage only. */
function maleReproductive(input: ReproductiveSettings): CharacterConfig["reproductive"] {
    const stage = input.stage;
    if (stage !== undefined && stage !== "pre_spermarche" && stage !== "post_spermarche") throw new Error("Male reproductive stage is invalid.");
    if (input.menstrualCycle || input.pregnancy || input.menopause || input.femaleStage || input.maleStage || input.adultPreMenarcheConfirmed !== undefined) {
        throw new Error("Female reproductive state cannot be configured for a male Character.");
    }
    return stage ? { stage } : undefined;
}
/** v0.8.19.206: the stages of a female or a diverse Character, checked (a female one has `stage`; a diverse one `femaleStage` and `maleStage`). */
function checkedStages(sex: CharacterSex, input: ReproductiveSettings): { femaleStage: ReproductiveSettings["femaleStage"]; maleStage: ReproductiveSettings["maleStage"] } {
    const femaleStage = sex === "female" ? input.stage : input.femaleStage;
    const maleStage = sex === "diverse" ? input.maleStage : undefined;
    if (sex === "female" && femaleStage !== undefined && !["pre_menarche", "reproductive", "post_menopause"].includes(femaleStage)) throw new Error("Female reproductive stage is invalid.");
    if (sex === "diverse") {
        if (femaleStage !== undefined && !["pre_menarche", "reproductive", "post_menopause"].includes(femaleStage)) throw new Error("Female reproductive stage is invalid.");
        if (maleStage !== undefined && !["pre_spermarche", "post_spermarche"].includes(maleStage)) throw new Error("Male reproductive stage is invalid.");
    }
    return { femaleStage: femaleStage as ReproductiveSettings["femaleStage"], maleStage };
}
/** v0.8.19.206: the stages as the settings keep them for that type. */
function stageSettings(sex: CharacterSex, input: ReproductiveSettings): ReproductiveSettings {
    const { femaleStage, maleStage } = checkedStages(sex, input);
    const result: ReproductiveSettings = {};
    if (sex === "female" && femaleStage) result.stage = femaleStage;
    if (sex === "diverse" && femaleStage) result.femaleStage = femaleStage;
    if (sex === "diverse" && maleStage) result.maleStage = maleStage;
    if (femaleStage === "pre_menarche" && input.adultPreMenarcheConfirmed === true) result.adultPreMenarcheConfirmed = true;
    return result;
}
/** v0.8.19.206: a female or a diverse Character: the stages, then the cycle, the pregnancy and the menopausal symptoms its stage allows. */
function femaleSideReproductive(sex: CharacterSex, input: ReproductiveSettings): CharacterConfig["reproductive"] {
    const femaleStage = sex === "female" ? input.stage : input.femaleStage;
    const result = stageSettings(sex, input);
    if (input.menstrualCycle) {
        if (femaleStage !== "reproductive") throw new Error("Menstrual cycle requires reproductive stage.");
        result.menstrualCycle = checkedCycle(input.menstrualCycle);
    }
    if (input.pregnancy) {
        if (femaleStage !== "reproductive") throw new Error("Pregnancy requires reproductive stage.");
        result.pregnancy = checkedPregnancy(input.pregnancy);
    }
    if (input.menopause) {
        if (femaleStage !== "reproductive" && femaleStage !== "post_menopause") throw new Error("Menopausal symptoms require the reproductive or post-menopause stage.");
        result.menopause = checkedMenopause(input.menopause);
    }
    return Object.keys(result).length ? result : undefined;
}
/** The reproductive settings checked for the Character's type (v0.8.19.206: one function for each type; this was 72). */
function normalizeReproductive(sex: CharacterSex | undefined, input: CharacterConfig["reproductive"]): CharacterConfig["reproductive"] {
    if (!input) return undefined;
    if (!sex || sex === "ai") throw new Error("AI Characters cannot have reproductive lifecycle settings.");
    if (sex === "unspecified") throw new Error("A Character whose type is not set has no reproductive settings.");
    if (sex === "prosthetic" || sex === "synthetic") return artificialReproductive(input);
    if (sex === "male") return maleReproductive(input);
    return femaleSideReproductive(sex, input);
}

/**
 * v0.8.19.89 (the next ten most complex functions to 20 or less, by meaning; this was 102): an edit of a
 * Character's settings in Heaven's Door, checked and merged with the stored settings, in parts: the names (updatedNames),
 * the type and its one-way changes (typeTransition), the pre-cyberization sex, the AI model (updatedModel), the switches
 * (updatedSwitches), the reproductive settings (updatedReproductive), and the settings as stored (updatedCharacter).
 */
/** v0.8.19.227 (from validateUpdate, complexity rule B): the pre-cyberization sex after an edit, checked against the type. */
function updatedPreCyberizationSex(current: CharacterConfig, input: Partial<CharacterConfig>, type: TypeTransition, cyberized: ReturnType<typeof cyberizedIdentity> | null): CharacterConfig["preCyberizationSex"] {
    // On cyberization the pre-cyberization sex is the stored Human type (whatever the client sent).
    const preCyberizationSex = cyberized
        ? cyberized.preCyberizationSex
        : normalizePreCyberizationSex(input.preCyberizationSex ?? current.preCyberizationSex);
    if (preCyberizationSex !== undefined && type.requestedSex !== "prosthetic" && !(type.requestedSex === "synthetic" && type.syntheticSince)) throw new Error("preCyberizationSex is only valid for a prosthetic body (or a Synthetic that was one).");
    return preCyberizationSex;
}

function validateUpdate(record: IndependentCharacterRecord, current: CharacterConfig, input: Partial<CharacterConfig>, now = new Date(), lifecycle?: boolean): CharacterConfig {
    const { name, birthDate } = updatedNames(current, input);
    const type = typeTransition(current, input, now);
    if (input.lineage !== undefined && !isDeepStrictEqual(input.lineage ?? null, current.lineage ?? null)) {
        throw new Error("The lineage is recorded by a fork and cannot be edited.");
    }
    const cyberized = type.cyberizing ? cyberizedIdentity(current, now, "accident") : null;
    const preCyberizationSex = updatedPreCyberizationSex(current, input, type, cyberized);
    const model = updatedModel(record, current, input);
    const cognition = normalizeCognitionOverrides(type.requestedSex, input.cognition ?? current.cognition, true);
    checkConsultModels(record, cognition); // v0.8.19.115
    const switches = updatedSwitches(current, input);
    const features = { ...featureConfig(record), ...(lifecycle === undefined ? {} : { reproductiveLifecycle: lifecycle }) };
    const reproductive = updatedReproductive(current, input, type, birthDate, cyberized, features.reproductiveLifecycle === true, now);
    return updatedCharacter(current, { name, birthDate, model: model.id, type, cognition, switches, preCyberizationSex, cyberized, reproductive, values: editedValues(current, input) });
}

/** v0.8.19.115: the AI models the Character consults in its mind are AI models of its own models.json. */
// v0.8.19.132: an entry is an id or { model, pattern }.
function checkConsultModels(record: IndependentCharacterRecord, cognition: CognitionOverrides | undefined): void {
    const known = new Set(modelsFile(record).models.map((item) => item.id));
    const unknown = (cognition?.consultModels ?? []).map((entry) => consultParts(entry).model).filter((id) => !known.has(id));
    if (unknown.length) throw new Error(`Model ${unknown.join(", ")} does not exist in this Character.`);
}
/** v0.8.19.89: the id and the card's file name stay; the name (1 to 80 characters) and the birth date (v0.8.13.22: optional; a real date when given). */
function updatedNames(current: CharacterConfig, input: Partial<CharacterConfig>): { name: string; birthDate: string } {
    const id = String(input.id ?? current.id).trim();
    const cardFile = String(input.cardFile ?? current.cardFile).trim();
    if (id !== current.id) throw new Error("Character ID is immutable in Heaven's Door.");
    if (cardFile !== current.cardFile) throw new Error("Character card filename is immutable in Heaven's Door.");
    const name = String(input.name ?? current.name).trim();
    if (!name || name.length > 80) throw new Error("Character name must be 1 to 80 characters.");
    const birthDate = String(input.birthDate ?? current.birthDate).trim();
    if (birthDate && !validDate(birthDate)) throw new Error("Character birthDate must be a real YYYY-MM-DD date (or empty).");
    return { name, birthDate };
}

type TypeTransition = {
    currentSex: CharacterType; requestedSex: CharacterType; typeChange: boolean; sexChange: boolean; cyberizing: boolean;
    sexChanged: boolean; syntheticSince: string | undefined;
};
/**
 * v0.8.19.89 (from validateUpdate): the Character's type and the changes allowed. v0.8.15.26: the one check of the type
 * (cognition.ts); a request without a type keeps the stored one. v0.8.10.17 / v0.8.13.1: a Human type (male / female /
 * diverse) can be changed to another Human type (a sex change: permanent history in sexChanged, no reproductive function
 * from then on) or cyberized (Human -> prosthetic, one way; sexChanged is left as it is). v0.8.13.2: cyberization in
 * Heaven's Door is the emergency operation after a traffic accident (cyberization-rules.ts). v0.8.13.22: a type that was not
 * set is set once, to male / female / diverse (not a sex change). v0.8.15.0: an AI can become a
 * Synthetic (an android body; it cannot be undone). v0.8.15.169: a Prosthetic can become a Synthetic
 * (one way); syntheticSince records when. Every other change is refused. T54 (0.9.34): which kind of change a request is (and
 * the refusal of any other) is typeChangeKind; typeTransition checks the two types and works out sexChanged and syntheticSince.
 */
function typeTransition(current: CharacterConfig, input: Partial<CharacterConfig>, now: Date): TypeTransition {
    const currentSex = characterType(current.sex, `Character ${current.id}`);
    const requestedSex = characterType(input.sex ?? currentSex, `Character ${current.id} (requested type)`);
    const { typeChange, sexChange, cyberizing, toSynthetic } = typeChangeKind(currentSex, requestedSex);
    const prostheticToSynthetic = toSynthetic && currentSex === "prosthetic";
    const syntheticSince = prostheticToSynthetic ? now.toISOString() : current.syntheticSince;
    return { currentSex, requestedSex, typeChange, sexChange, cyberizing, sexChanged: current.sexChanged === true || sexChange, syntheticSince };
}

type TypeChangeKind = { typeChange: boolean; sexChange: boolean; cyberizing: boolean; toSynthetic: boolean };
/** T54 (0.9.34): which kind of change of type a request is (a sex change, cyberizing, setting a type that is not set, to Synthetic); any other is refused. */
function typeChangeKind(currentSex: CharacterType, requestedSex: CharacterType): TypeChangeKind {
    if (requestedSex === currentSex) return { typeChange: false, sexChange: false, cyberizing: false, toSynthetic: false };
    const sexChange = isHumanSex(currentSex) && isHumanSex(requestedSex);
    const cyberizing = isHumanSex(currentSex) && requestedSex === "prosthetic";
    const settingType = currentSex === "unspecified" && isHumanSex(requestedSex);
    const toSynthetic = (currentSex === "ai" || currentSex === "prosthetic") && requestedSex === "synthetic";
    if (!sexChange && !cyberizing && !settingType && !toSynthetic) throw new Error(refusedTypeChange(currentSex));
    return { typeChange: true, sexChange, cyberizing, toSynthetic };
}

/** v0.8.19.89: why a change of type is refused, by the type it would change from. */
function refusedTypeChange(currentSex: CharacterType): string {
    if (currentSex === "unspecified") return "A type that is not set can be set only to male / female / diverse.";
    if (currentSex === "ai") return "An AI can be changed only to synthetic (which cannot be undone).";
    if (currentSex === "prosthetic") return "A prosthetic body can be changed only to synthetic (which cannot be undone).";
    return "Character type can be changed only among Human types (male / female / diverse) or from a Human type to prosthetic (cyberization, which cannot be undone).";
}

/** v0.8.15.19 (B3): the card's AI model is a models.json id (never matched by apiModel); another model must be selectable now. */
function updatedModel(record: IndependentCharacterRecord, current: CharacterConfig, input: Partial<CharacterConfig>): { id: string } {
    const modelId = String(input.model ?? current.model).trim();
    const model = modelsFile(record).models.find((item) => item.id === modelId);
    if (!model) throw new Error(`Model ${modelId} does not exist in this Character.`);
    if (model.id !== current.model && !characterModelOptions(current.id).models.some((item) => item.id === model.id)) {
        throw new Error(`Model ${model.id} is not selectable for this Character with the current provider/API-key configuration.`);
    }
    return model;
}

type UpdatedSwitches = { webSearch: boolean | undefined; cardSystemPrompt: unknown; cardPostHistoryInstructions: unknown; activeContextHover: unknown; cardGreetingChoice: unknown; modelFollowsDefault: unknown; typingSeconds: number | undefined };
/** v0.8.19.89: the switches (each a boolean when given) and the typing speed (clamped to 0..1, rounded to the 0.05 step). */
function updatedSwitches(current: CharacterConfig, input: Partial<CharacterConfig>): UpdatedSwitches {
    const webSearch = input.webSearch ?? current.webSearch;
    const cardSystemPrompt = input.cardSystemPrompt ?? current.cardSystemPrompt;
    const cardPostHistoryInstructions = input.cardPostHistoryInstructions ?? current.cardPostHistoryInstructions;
    const activeContextHover = input.activeContextHover ?? current.activeContextHover;
    const cardGreetingChoice = input.cardGreetingChoice ?? current.cardGreetingChoice; // T280
    const modelFollowsDefault = input.modelFollowsDefault ?? current.modelFollowsDefault; // T339
    for (const [name, value] of [["webSearch", webSearch], ["cardSystemPrompt", cardSystemPrompt], ["cardPostHistoryInstructions", cardPostHistoryInstructions], ["activeContextHover", activeContextHover], ["cardGreetingChoice", cardGreetingChoice], ["modelFollowsDefault", modelFollowsDefault]] as const) {
        if (value !== undefined && typeof value !== "boolean") throw new Error(`${name} must be boolean.`);
    }
    const typingSeconds = normalizeTypingSecondsPerCharacter(input.typingSecondsPerCharacter ?? current.typingSecondsPerCharacter);
    return { webSearch, cardSystemPrompt, cardPostHistoryInstructions, activeContextHover, cardGreetingChoice, modelFollowsDefault, typingSeconds };
}

/**
 * v0.8.19.89 (from validateUpdate): the reproductive settings after the edit. After a change of sex: none (removed on the
 * change, even with the feature off, and refused afterwards; resending the old values with the change is accepted and
 * dropped). v0.8.13.22: none while the type is not set or there is no birth date (resending the old values is accepted).
 * On cyberization: Human-only body settings are dropped, an existing cycle becomes the artificial body's cycle (resending
 * the old values, or nothing, carries it over; prosthetic-shaped settings replace it). Else as edited, when the feature is on.
 */
function updatedReproductive(current: CharacterConfig, input: Partial<CharacterConfig>, type: TypeTransition, birthDate: string,
    cyberized: ReturnType<typeof cyberizedIdentity> | null, lifecycleOn: boolean, now: Date): CharacterConfig["reproductive"] {
    const sent = input.reproductive ?? undefined;
    if (hasNoReproductive(current, sent, type, birthDate)) return undefined;
    if (cyberized) {
        const resentOld = sent === undefined || isDeepStrictEqual(sent, current.reproductive);
        if (!lifecycleOn && !resentOld) throw new Error("Reproductive lifecycle editing is disabled for this Character.");
        return resentOld ? cyberized.reproductive : normalizeReproductive("prosthetic", sent);
    }
    if (!lifecycleOn && input.reproductive !== undefined && !isDeepStrictEqual(input.reproductive, current.reproductive)) {
        throw new Error("Reproductive lifecycle editing is disabled for this Character.");
    }
    return lifecycleOn
        ? withPubertyTransition(type.requestedSex, current.reproductive, normalizeReproductive(type.requestedSex, input.reproductive ?? current.reproductive), now)
        : current.reproductive;
}

/** v0.8.19.89: no reproductive settings (after a change of sex; while the type is not set or there is no birth date), refusing new ones sent */
function hasNoReproductive(current: CharacterConfig, sent: CharacterConfig["reproductive"], type: TypeTransition, birthDate: string): boolean {
    const sentSomething = sent !== undefined && Object.keys(sent).length > 0;
    if (type.sexChanged) {
        if (sentSomething && !(type.typeChange && isDeepStrictEqual(sent, current.reproductive))) {
            throw new Error("This Character has no reproductive function (its type was changed); reproductive settings cannot be set.");
        }
        return true;
    }
    if (type.requestedSex !== "unspecified" && birthDate) return false;
    if (sentSomething && !isDeepStrictEqual(sent, current.reproductive)) {
        throw new Error(type.requestedSex === "unspecified" ? "A Character whose type is not set has no reproductive settings." : "A Character without a birth date has no reproductive settings.");
    }
    return true;
}

/** v0.8.19.89 (from validateUpdate): the settings as stored: the stored ones with the edit; a value at its default is stored as absent. */
function updatedCharacter(current: CharacterConfig, edit: {
    name: string; birthDate: string; model: string; type: TypeTransition; cognition: CharacterConfig["cognition"]; switches: UpdatedSwitches;
    preCyberizationSex: CharacterConfig["preCyberizationSex"]; cyberized: ReturnType<typeof cyberizedIdentity> | null; reproductive: CharacterConfig["reproductive"];
    values: CharacterConfig["values"];
}): CharacterConfig {
    const { switches } = edit;
    return {
        ...current,
        name: edit.name,
        birthDate: edit.birthDate,
        model: edit.model,
        ...updatedBodyFields(current, edit),
        ...(edit.cognition ? { cognition: edit.cognition } : { cognition: undefined }),
        ...(switches.webSearch === undefined ? { webSearch: undefined } : { webSearch: switches.webSearch }),
        cardSystemPrompt: switches.cardSystemPrompt === true ? true : undefined,
        cardPostHistoryInstructions: switches.cardPostHistoryInstructions === true ? true : undefined,
        activeContextHover: switches.activeContextHover === true ? true : undefined,
        cardGreetingChoice: switches.cardGreetingChoice === true ? true : undefined, // T280
        modelFollowsDefault: switches.modelFollowsDefault === true ? true : undefined, // T339
        // Kept on cyberization: the second day after the surgery the body types at the former speed.
        typingSecondsPerCharacter: switches.typingSeconds === undefined || switches.typingSeconds === DEFAULT_TYPING_SECONDS_PER_CHARACTER ? undefined : switches.typingSeconds,
        values: edit.values,
    };
}

/** v0.8.19.227 (from updatedCharacter, complexity rule B): the type and the body's settings and history as stored after an edit. */
function updatedBodyFields(current: CharacterConfig, edit: { type: TypeTransition; preCyberizationSex: CharacterConfig["preCyberizationSex"]; cyberized: ReturnType<typeof cyberizedIdentity> | null; reproductive: CharacterConfig["reproductive"] }): Partial<CharacterConfig> {
    const { type, cyberized } = edit;
    return {
        ...(type.requestedSex ? { sex: type.requestedSex } : {}),
        ...(type.sexChanged ? { sexChanged: true as const } : { sexChanged: undefined }),
        ...(edit.preCyberizationSex ? { preCyberizationSex: edit.preCyberizationSex } : { preCyberizationSex: undefined }),
        // Never taken from the client: recorded by the cyberization and kept afterwards.
        ...(cyberized ? { cyberization: cyberized.cyberization } : current.cyberization ? { cyberization: current.cyberization } : { cyberization: undefined }),
        // v0.8.15.169: never taken from the client: recorded by the Prosthetic -> Synthetic change and kept afterwards.
        ...(type.syntheticSince ? { syntheticSince: type.syntheticSince } : { syntheticSince: undefined }),
        ...(edit.reproductive ? { reproductive: edit.reproductive } : { reproductive: undefined }),
    };
}

/** v0.8.19.227: the card's values after an edit: as sent (an empty list clears them), else the stored ones. */
function editedValues(current: CharacterConfig, input: Partial<CharacterConfig>): CharacterConfig["values"] {
    return valuesField(input.values === undefined ? current.values : input.values).values;
}

function toCardConfig(currentCard: CharacterCardYaoriConfig, character: CharacterConfig): CharacterCardYaoriConfig {
    return {
        version: 1,
        enabled: currentCard.enabled !== false,
        id: character.id,
        ...(character.birthDate ? { birthDate: character.birthDate } : {}),
        model: character.model,
        ...(character.cognition ? { cognition: structuredClone(character.cognition) } : {}),
        ...(character.webSearch === undefined ? {} : { webSearch: character.webSearch }),
        ...(character.cardSystemPrompt ? { cardSystemPrompt: true } : {}),
        ...(character.cardPostHistoryInstructions ? { cardPostHistoryInstructions: true } : {}),
        ...(character.activeContextHover ? { activeContextHover: true } : {}),
        ...(character.cardGreetingChoice ? { cardGreetingChoice: true } : {}), // T280
        ...(character.modelFollowsDefault ? { modelFollowsDefault: true } : {}), // T339
        ...(character.typingSecondsPerCharacter !== undefined ? { typingSecondsPerCharacter: character.typingSecondsPerCharacter } : {}),
        ...valuesField(character.values),
        // v0.8.15.8: the producer is the Character's own profile (DEVELOPMENT-HANDOVER 3: "not lost by an edit in HD"); a save
        // rebuilt this config without it, so every save in Heaven's Door erased the producer. Kept as it is.
        ...(currentCard.producer ? { producer: structuredClone(currentCard.producer) } : {}),
        ...(currentCard.lineage ? { lineage: structuredClone(currentCard.lineage) } : {}),
        // T132: the personas are the Character's (it checks them); an edit here keeps them as written, whatever they are (R27).
        ...(currentCard.personas !== undefined ? { personas: structuredClone(currentCard.personas) } : {}),
        ...cardBodyConfig(currentCard, character),
    };
}

/** v0.8.19.227 (from toCardConfig, complexity rule B): the type and the body's settings and history as the card stores them. */
function cardBodyConfig(currentCard: CharacterCardYaoriConfig, character: CharacterConfig): Partial<CharacterCardYaoriConfig> {
    return {
        ...(character.sex ? { sex: character.sex } : {}),
        ...(character.preCyberizationSex ? { preCyberizationSex: character.preCyberizationSex } : {}),
        ...(character.cyberization ? { cyberization: structuredClone(character.cyberization) } : {}),
        ...(character.syntheticSince ? { syntheticSince: character.syntheticSince } : {}), // v0.8.15.169
        // v0.8.10.17: permanent; kept even if a caller left it out.
        ...(character.sexChanged || currentCard.sexChanged === true ? { sexChanged: true } : {}),
        ...(character.reproductive && !character.sexChanged && currentCard.sexChanged !== true ? { reproductive: structuredClone(character.reproductive) } : {}),
    };
}

/** v0.8.13.27: whether a birth date is 18 or more years ago on the given local date (YYYY-MM-DD). */
export function isAdultOn(birthDate: string | undefined, localDate: string): boolean {
    if (!birthDate || !validDate(birthDate)) return false;
    return birthdayInYear(birthDate, Number(birthDate.slice(0, 4)) + ADULT_AGE) <= localDate;
}
export const ADULT_AGE = 18;

/**
 * v0.8.13.27: `reproductiveLifecycle` (optional boolean) turns this Character's config/features.json reproductiveLifecycle
 * on or off together with the save. Turning it on needs a Character aged 18 or over whose body can have the settings;
 * turning it off is always allowed (the stored body settings are kept, as before, and stop being used).
 * v0.8.23.21 (T130): jurisdictionSwitch is saved with its model by updateJurisdiction ([Detailed settings] of the AI model).
 */
export function updateCharacter(characterId: string, input: Partial<CharacterConfig> & { reproductiveLifecycle?: unknown }): CharacterConfig {
    const record = recordForCharacter(characterId);
    const current = characterFromRecord(record);
    const { reproductiveLifecycle: wanted, ...settings } = input;
    const switches = { reproductiveLifecycle: booleanSwitch("reproductiveLifecycle", wanted) };
    const features = featureConfig(record);
    const updated = validateUpdate(record, current, settings, new Date(), switches.reproductiveLifecycle);
    if (switches.reproductiveLifecycle === true && !features.reproductiveLifecycle) assertBodySettingsMayTurnOn(updated);
    const { filePath, card } = characterCard(record);
    if (!card.yaoriConfig) throw new Error("Character card configuration is missing.");
    updateCharacterYaoriConfigInPng(filePath, toCardConfig(card.yaoriConfig, updated), updated.name);
    rmSync(safeCharacterPath(record, PENDING_MODEL_FILE), { force: true }); // the AI model saved is the newer choice (waitingModel)
    writeFeatureSwitches(record, features, switches);
    return characterFromRecord(record);
}

/** v0.8.23.18 (out of updateCharacter, R24): a switch of features.json as a save sends it (absent: not changed); not a boolean is refused. */
function booleanSwitch(name: string, value: unknown): boolean | undefined {
    if (value !== undefined && typeof value !== "boolean") throw new Error(`${name} must be boolean.`);
    return value;
}

/** v0.8.13.27 (out of updateCharacter, v0.8.23.18 R24): the body settings are turned on only for a Character aged 18 or over whose type has a body. */
function assertBodySettingsMayTurnOn(updated: CharacterConfig): void {
    if (updated.sexChanged || !updated.sex || updated.sex === "ai" || updated.sex === "unspecified") {
        throw new Error("This Character's type has no body / reproductive settings.");
    }
    if (!isAdultOn(updated.birthDate, localDateIn(new Date(), heavensDoorTimeZone()))) { // T330: the zone of all chats
        throw new Error("Body / reproductive settings can be turned on only for a Character aged 18 or over.");
    }
}

/**
 * v0.8.23.21 (T130): jurisdictionSwitch and the model that makes a refused remark once more (null: the Character chooses it from
 * its fallback order), saved together from the AI model's [Detailed settings]. The model must be one of the Character's AI models.
 */
export function updateJurisdiction(characterId: string, input: { jurisdictionSwitch?: unknown; jurisdictionModel?: unknown }): CharacterConfig["features"] {
    const record = recordForCharacter(characterId);
    const on = booleanSwitch("jurisdictionSwitch", input.jurisdictionSwitch);
    if (on === undefined) throw new Error("jurisdictionSwitch must be boolean.");
    const raw = storedCharacterFeatures(record); // read once: compared, written back and answered from it (R16)
    const model = jurisdictionModelOf(characterId, input.jurisdictionModel, featuresOf(raw).jurisdictionModel);
    const switches = { jurisdictionSwitch: on, jurisdictionModel: model };
    writeFeatureSwitches(record, featuresOf(raw), switches, raw);
    return { ...featuresOf(raw), ...switches };
}

/**
 * v0.8.23.21.5 (T130): the model a save of [Detailed settings] may choose: null (automatic), the one already chosen (kept as it
 * is), or one the AI model pull-down offers (usable now: characterModelOptions); anything else is refused.
 */
function jurisdictionModelOf(characterId: string, model: unknown, saved: string | null): string | null {
    if (model === null) return null;
    if (typeof model === "string" && (model === saved || characterModelOptions(characterId).models.some((entry) => entry.id === model))) return model;
    throw new Error("jurisdictionModel must be null, the model already chosen, or one of the AI models the Character can use now.");
}

/** v0.8.23.18 (out of updateCharacter, R24): the switches that change, written into features.json in one write (what else it holds kept). */
function writeFeatureSwitches(record: IndependentCharacterRecord, features: CharacterConfig["features"], switches: { reproductiveLifecycle?: boolean; jurisdictionSwitch?: boolean; jurisdictionModel?: string | null }, read?: StoredFeatures): void {
    const changes = Object.fromEntries(Object.entries(switches).filter(([key, value]) => value !== undefined && value !== features[key as keyof typeof switches]));
    if (!Object.keys(changes).length) return;
    const featuresPath = safeCharacterPath(record, "config", "features.json");
    const raw = read ?? storedCharacterFeatures(record); // v0.8.22.20 (R10): what is written back is what was read through the entry (v0.8.23.21: given when the caller read it)
    replaceFileDurableSync(featuresPath, `${JSON.stringify({ ...raw, ...changes }, null, 2)}\n`, "utf8");
}

/**
 * v0.8.13.6: what a fork copies from (fork.ts): the Character's folder, its own card and whether a Human type may be
 * forked (config/features.json humanFork, default false).
 */
export function forkSource(characterId: string): {
    characterId: string; instanceId: string; directory: string; cardFile: string; yaoriConfig: CharacterCardYaoriConfig;
    name: string; birthDate: string; sex: CharacterSex; humanFork: boolean;
} {
    const record = recordForCharacter(characterId);
    const character = characterFromRecord(record);
    const { cardFile, card } = characterCard(record);
    if (!card.yaoriConfig) throw new Error("Character card configuration is missing.");
    const features = storedCharacterFeatures(record);
    return {
        characterId: record.characterId, instanceId: record.instanceId, directory: record.directory, cardFile, yaoriConfig: structuredClone(card.yaoriConfig),
        name: character.name, birthDate: character.birthDate, sex: character.sex, humanFork: features.humanFork === true,
    };
}

export function getCharacterCard(characterId: string) {
    const record = recordForCharacter(characterId);
    const { filePath, cardFile } = characterCard(record);
    const card = loadCharacterCardFromPng(filePath);
    // v0.8.10.14: system_prompt / post_history_instructions are only shown (read-only) next to their switches.
    return { characterId, cardFile, keyword: card.keyword, description: card.description, personality: card.personality, firstMes: card.firstMes,
        systemPrompt: card.systemPrompt, postHistoryInstructions: card.postHistoryInstructions,
        assets: card.assets, // T279: the card's pictures and other files (Card information in the editor)
        ...cardEditorFields(card) }; // T280: the scenario, nickname, greetings, the author's notes, sources and dates
}

/** v0.8.10.13: personality and first_mes are optional and may be empty; description stays required. */
export function updateCharacterCardDescription(
    characterId: string,
    text: CardFileTexts, // T280: and the scenario, nickname and greetings
    expectedCardFile?: string,
) {
    const record = recordForCharacter(characterId);
    const { filePath, cardFile } = characterCard(record);
    if (expectedCardFile && expectedCardFile !== cardFile) throw new Error(`PNG card changed from ${expectedCardFile} to ${cardFile}. Reload the card first.`);
    const card = updateCharacterCardInPng(filePath, text);
    return {
        ok: true, characterId, cardFile, keyword: card.keyword, description: card.description,
        personality: card.personality, firstMes: card.firstMes, ...cardEditorFields(card), restartRequired: true,
    };
}

/** T132: the personas of the Character's card as written (none: an empty list), and the AI models a persona may name (personas.ts). */
/**
 * T132 (R16): what the window of the personas reads of a Character, once each: its folder, its card, its type, and its models.json
 * (the AI models the window offers: usable now; and those the Character checks a persona's model against when it starts).
 */
function personasWindowOf(characterId: string) {
    const record = recordForCharacter(characterId);
    const { filePath, cardFile, card } = characterCard(record);
    if (!card.yaoriConfig) throw new Error("Character card configuration is missing.");
    const file = modelsFile(record);
    const offered = characterModelOptions(characterId, "", { record, file }).models;
    return { record, filePath, yaori: card.yaoriConfig, offered, usable: new Set(offered.map((model) => model.id)), known: new Set(file.models.map((model) => model.id)),
        character: { id: record.characterId, sex: characterType(card.yaoriConfig.sex, `Character ${record.characterId} card data/characters/${cardFile}`) } };
}

export function characterPersonas(characterId: string): { personas: Array<Record<string, unknown>>; models: Array<{ id: string; label: string }> } {
    const opened = personasWindowOf(characterId);
    const models = opened.offered.map((model) => ({ id: model.id, label: model.label }));
    const stored: unknown = opened.yaori.personas;
    if (stored === undefined) return { personas: [], models }; // a card with no personas has none
    // R10: a list of a wrong shape is this Character's error (as when it starts), never shown as another list the opened could save over
    validatedPersonas(stored, opened.character, (id) => opened.known.has(id), "extensions.yaori");
    return { personas: structuredClone(stored as Array<Record<string, unknown>>), models };
}

/** T132: the personas written into the Character's card (checked by personas.ts; an empty list removes them); it reads them when it starts. */
export function updateCharacterPersonas(characterId: string, raw: unknown): { personas: Array<Record<string, unknown>>; restartRequired: true } {
    const opened = personasWindowOf(characterId);
    const personas = checkedPersonas(raw, opened.character, opened, opened.yaori.personas ?? []);
    const { personas: _before, ...rest } = opened.yaori;
    updateCharacterYaoriConfigInPng(opened.filePath, personas.length ? { ...rest, personas } : rest);
    return { personas, restartRequired: true };
}

/** v0.8.10.15: the card PNG as stored, for export (reading is fine whether the Character runs or not); T280: its modification_date the export's time. */
export function characterCardPng(characterId: string): { png: Buffer; name: string } {
    const record = recordForCharacter(characterId);
    const { filePath, card } = characterCard(record);
    return { png: exportedCardFile(filePath), name: card.name }; // T280: with modification_date the time of the export
}

/**
 * v0.8.15.118 (icons in Heaven's Door's Character list): the card PNG, whose picture is the
 * Character's icon, found without reading or parsing it (the list asks for it with its ETag and gets 304 while the card
 * is unchanged). The same file as characterCard reads: data/characters/<characterId>.png.
 */
export function characterCardImageFile(characterId: string): { filePath: string; size: number; mtimeMs: number } {
    const record = recordForCharacter(characterId);
    const { cardFile, filePath } = characterCardFile(record);
    if (!existsSync(filePath)) throw new Error(`Character ${record.instanceId} has no card data/characters/${cardFile}.`);
    const { size, mtimeMs } = statSync(filePath);
    return { filePath, size, mtimeMs };
}

export function replaceCharacterCardImage(characterId: string, image: Buffer) {
    const record = recordForCharacter(characterId);
    const { filePath, cardFile } = characterCard(record);
    replaceCharacterImageInPng(filePath, image);
    return { ok: true, characterId, cardFile, restartRequired: true };
}

export function serviceUiSettings(): { locale: string } {
    return { locale: serviceSettings().ui.locale };
}

/**
 * v0.8.15.0: what Heaven's Door needs for a Character's RAG: whether its type is given RAG below the full editor (AI,
 * Synthetic; v0.8.19.216: the full editor, Heaven's Door's own, gives it to every type) and the limit of the documents put in
 * every time (30% of the smallest context window of its model and that model's fallbacks).
 */
export function characterRagSetting(characterId: string): { available: boolean; limitTokens: number } {
    const record = recordForCharacter(characterId);
    const character = characterFromRecord(record);
    const models = modelsFile(record).models as Array<{ id: string; contextWindowTokens?: number; fallback?: string[] }>;
    return { available: character.sex === "ai" || character.sex === "synthetic", limitTokens: ragLimitTokens(models, character.model) };
}

/** v0.8.15.169: `syntheticSince` as stored (an ISO-8601 date and time), or undefined when absent. */
function normalizeSyntheticSince(value: unknown): string | undefined {
    if (value === undefined || value === null || (typeof value === "string" && !value.trim())) return undefined;
    if (typeof value !== "string") throw new Error("syntheticSince must be an ISO-8601 date and time.");
    const ms = /^\d{4}-\d{2}-\d{2}T/u.test(value.trim()) ? Date.parse(value.trim()) : Number.NaN;
    if (!Number.isFinite(ms)) throw new Error("syntheticSince must be an ISO-8601 date and time.");
    return new Date(ms).toISOString();
}

/** One model of a Character's config/models.json, checked as the Character checks it (models-file.ts); with its key's environment name. */
function checkedModelEntry(model: ModelsFile["models"][number], instanceId: string): ModelsFile["models"][number] {
    if (!model || typeof model !== "object") throw new Error(`Character ${instanceId} has an invalid model entry.`);
    if (typeof model.id !== "string" || !model.id.trim()) throw new Error(`Character ${instanceId} has a model without an id.`);
    if (typeof model.label !== "string" || !model.label.trim()) throw new Error(`Character ${instanceId} model ${model.id} has no label.`);
    if (!PROVIDERS.has(model.provider)) throw new Error(`Character ${instanceId} model ${model.id} has an unsupported provider.`);
    return { ...structuredClone(model), apiKeyEnv: modelKeyEnv(model, instanceId) };
}

/**
 * A model's key's environment name. v0.8.15.19 (B8): apiKeyEnv is inferred only for sakana (SAKANA_API_KEY, as the Character's
 * models-file.ts); any other model without a valid apiKeyEnv is an error. v0.8.15.152: a local LLM's key is optional too
 * (LOCAL_LLM_API_KEY when left out).
 */
function modelKeyEnv(model: ModelsFile["models"][number], instanceId: string): string {
    const apiKeyEnv = typeof model.apiKeyEnv === "string" ? model.apiKeyEnv.trim() : "";
    const keyOptional = model.provider === "sakana" || model.provider === "local";
    if ((!keyOptional || apiKeyEnv) && !ENV_NAME_PATTERN.test(apiKeyEnv)) throw new Error(`Character ${instanceId} config/models.json model ${model.id} has no valid apiKeyEnv.`);
    return apiKeyEnv || (model.provider === "local" ? LOCAL_LLM_API_KEY_ENV : API_KEY_SLOT_ENVS.sakana_subscription);
}
