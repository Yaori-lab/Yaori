import { isMainThread, workerData } from "node:worker_threads";
import { assertKnownCognitionFields, characterType, cognitionFamily, normalizeCognitionOverrides, type CharacterType, type CognitionOverrides, type ConsultEntry } from "./cognition.ts";
import { parseJsonWithSource } from "./json-diagnostics.ts";
import { setDetailedDiagnosticsEnabled } from "./detailed-diagnostics.ts";
import {
    existsSync,
    mkdirSync,
    readdirSync,
    rmSync,
    statSync, // T279
} from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { ApiKeyProvider } from "./model.ts";
import { getConfiguredTimeZone, setConfiguredTimeZone } from "./time-zone.ts";
import { YAORI_INDEPENDENT_CHARACTER_PROTOCOL } from "./independent-character-protocol.ts";
import { FIRST_CYCLE_DAYS, manualPubertyTransition, validatedPubertyRecords, type PubertyKind } from "./puberty-rules.ts";
import { cyberizedIdentity, normalizeCyberizationRecord, type CyberizationReason, type CyberizationRecord } from "./cyberization-rules.ts";
import { ModelDetailsError, PENDING_MODEL_ENTRY_FILE, detailsOf, PENDING_MODEL_ENTRY_SCHEMA, parsePendingEntries, savePending, withPendingEntries, type ModelDetails, type PendingModelEntry, type RawModels } from "./model-entry.ts";
import { localModelLabel, routerKeyOfEntry,
    imageChainOf,
    imageModelOf,
    validateModels,
    type EmbeddingModelEntry,
    type ImageModelEntry,
    type LongMemoryEmbeddingConfig,
    type ModelConfig,
    type ModelPricing,
    type ModelsFile,
    type SemanticKnowledgeEmbeddingConfig,
} from "./models-file.ts";
export type {
    LongMemoryEmbeddingConfig,
    LongMemoryEmbeddingProvider,
    ModelConfig,
    ModelReasoningConfig,
    ModelVerbosity,
    ReasoningEffort,
    SemanticKnowledgeEmbeddingConfig,
} from "./models-file.ts";
import {
    normalizeTypingSecondsPerCharacter,
    DEFAULT_TYPING_SECONDS_PER_CHARACTER,
    replaceCharacterImageInPng,
    valuesField,
    updateCharacterYaoriConfigInPng,
    validateId,
    validateName,
    cardPictures, // T279
    type CardPicture, // T279
    type CharacterCardYaoriConfig,
} from "./character-card.ts";
import { passStoredDataError, requiredCharacterCard, storedCharacterCard } from "./stored-card.ts";
import { placeWrittenSync, writeFileDurableSync } from "./durable-file.ts";
import { personaModels, validatedPersonas, type PersonaCard } from "./persona.ts"; // T132; T227: personaModels
import { fittedPicture } from "./character-picture.ts"; // v0.8.19.73
import { embeddingApiKey, resolveCharacterApiKey } from "./api-keys.ts";
import { serverEmbedding, serverEmbeddingRegistered, type EmbeddingSummary } from "./embedding-summary.ts";
import { PENDING_CUSTOM_MODELS_FILE, parsePendingCustomModels, withCustomModels } from "./custom-models.ts"; // v0.8.18.11
import { withParticipation } from "./group-participation.ts"; // T191 (R24/T54)
import { StoredDataError, assertKnownFields, storedJson, storedOneOf, storedProblem, storedShape, storedText } from "./stored-file.ts"; // v0.8.22.29, v0.8.22.30, v0.8.22.39
import { PENDING_IMAGE_MODELS_FILE, imageModelsChangeOf, imageModelsView, parsePendingImageModels, withImageModelsChange, type ImageModelsView, type PendingImageModels } from "./image-server-choice.ts"; // v0.8.15.174
import { changeLabel, embeddingChangeOf, embeddingConfigOf, embeddingConfigsOf, embeddingSummaryFor, embeddingView, mergedPendingEmbedding, parsePendingEmbedding, pendingEmbeddingText, pendingView, withPendingEmbedding, PENDING_EMBEDDING_FILE, type EmbeddingView, type PendingEmbedding } from "./embedding-choice.ts";

export type UserSex = "male" | "female" | "diverse";

export type UserProfile = {
    id: string;
    name: string;
    /** As Akane Chat tells it; omitted when it does not. */
    birthDate?: string;
    /** USER identity presented to characters. Omitted means unspecified. */
    sex?: UserSex;
    profile?: string;
};

/**
 * v0.8.13.22: "unspecified" (Not set) is Human (human cognition) without reproductive settings; Heaven's Door changes it once to male / female / diverse.
 * v0.8.15.26: the list is cognition.ts CHARACTER_TYPES.
 */
export type CharacterSex = CharacterType;
export type PreCyberizationSex = "male" | "female" | "diverse";
export type FemaleReproductiveStage = "pre_menarche" | "reproductive" | "post_menopause";
export type MaleReproductiveStage = "pre_spermarche" | "post_spermarche";
export type ReproductiveStage = FemaleReproductiveStage | MaleReproductiveStage;

/**
 * v0.8.13.59: the USER a Character belongs to for now, part of its own profile (its card). v0.8.15.134 (A4: "Producer"): its producer — before, the provisional name "owner".
 */
export type CharacterProducer = { id: string; name?: string };
const PRODUCER_FIELDS = { id: true, name: true } satisfies Record<keyof CharacterProducer, true>;
function normalizeCharacterProducer(value: unknown): CharacterProducer | undefined {
    if (value === undefined || value === null) return undefined;
    const raw = value as { id?: unknown; name?: unknown };
    if (typeof raw !== "object" || typeof raw.id !== "string" || !/^[A-Za-z0-9_-]{1,80}$/u.test(raw.id)) throw new Error("producer.id must be a USER ID.");
    if (raw.name !== undefined && typeof raw.name !== "string") throw new Error("producer.name must be a string.");
    const name = typeof raw.name === "string" ? raw.name.replace(/[\u0000-\u001f\u007f]/gu, " ").trim().slice(0, 200) : "";
    return { id: raw.id, ...(name ? { name } : {}) };
}

export type CharacterLineageConfig = {
    /** Character branch this character forked from. The relation is treated as shared-origin, not ownership. */
    forkedFrom: string;
    /** ISO-8601 timestamp at which the two branches became separate. */
    forkedAt: string;
    /** Same-group-chat events remain first-hand experiences for both branches. */
    sharedExperience?: boolean;
    /**
     * v0.8.13.6: the fork source's name at the fork. A fork lives in its own folder without the source's card; this name
     * stands for the source (prompts, recall labels). v0.8.15.21: required; a card with lineage but without it is a
     * configuration error (the source's card is never loaded, so there is nothing else to name it by).
     */
    forkedFromName: string;
};

export type CharacterConfig = {
    id: string;
    name: string;
    cardFile: string;
    /** v0.8.13.22: optional. Without it no age is computed or written into prompts, and reproductive settings are not allowed. */
    birthDate?: string;
    /** Model ID in models.json; the provider is determined from it. */
    model: string;
    cognition?: CognitionOverrides;
    webSearch?: boolean;
    /** v0.8.10.14: add the card's system_prompt to the utterance prompt (off when absent). */
    cardSystemPrompt?: boolean;
    /** v0.8.10.14: put the card's post_history_instructions after the live conversation (off when absent). */
    cardPostHistoryInstructions?: boolean;
    /** v0.8.11.3: Akane Chat may show the Active Context hover on this Character's avatar (off when absent). */
    activeContextHover?: boolean;
    /** T280: a new individual chat opens with one of the card's greetings (card-greetings.ts; off: first_mes only). */
    cardGreetingChoice?: boolean;
    /** T339: its AI model follows the default AI model of the settings (the editor's [Auto] of Cognition / Memory; followDefaultModel). Off when absent. */
    modelFollowsDefault?: boolean;
    /** v0.8.11.3: Human types' typing speed, seconds per character (0..1, step 0.05; 0.1 when absent (v0.8.19.48); 0 = at once). */
    typingSecondsPerCharacter?: number;
    /** v0.8.19.227: the values written in the card: its core (what it holds important and good), one a line. Read whole into its description; never changed by the Character itself. */
    values?: string[];
    /** T132: the other personas its card lists (persona.ts); absent: only the card's own. */
    personas?: PersonaCard[];
    lineage?: CharacterLineageConfig | null;
    /** v0.8.13.59: the USER it belongs to for now (v0.8.15.134: its producer, before "owner"; see CharacterCardYaoriConfig.producer). */
    producer?: CharacterProducer;
    /** Kept in the card even when the reproductive feature is off. */
    sex?: CharacterSex;
    /** Biological/gender classification retained from before full-body cyberization. Prosthetic Body only (v0.8.15.169: kept as history by a Synthetic that was a Prosthetic). */
    preCyberizationSex?: PreCyberizationSex;
    /**
     * v0.8.10.17: the type was changed after creation (Heaven's Door, among Human types). Permanent: such a
     * Character has no reproductive function (no menarche/spermarche, pregnancy or menstrual cycle) and no
     * `reproductive` settings.
     */
    sexChanged?: true;
    /**
     * v0.8.13.2: when and why this Prosthetic body was cyberized ("accident": in Heaven's Door; "elective": the
     * Character's own wish, approved in Akane Chat). Set by the cyberization only; never edited. Prosthetic only
     * (v0.8.15.169: kept as history by a Synthetic that was a Prosthetic).
     */
    cyberization?: CyberizationRecord;
    /**
     * v0.8.15.169: when this Synthetic was a Prosthetic body before (Heaven's Door, one way; it
     * cannot be undone). Set by that change only; never edited. Synthetic only. With it, cyberization and
     * preCyberizationSex are the history of the person it came from.
     */
    syntheticSince?: string;
    reproductive?: {
        /** Legacy/single-axis stage used by male/female cards. */
        stage?: ReproductiveStage;
        /** Gender-diverse cards can independently expose both biological tracks. */
        femaleStage?: FemaleReproductiveStage;
        maleStage?: MaleReproductiveStage;
        /** Adult + pre-menarche is not auto-applied to prompts unless explicitly confirmed. */
        adultPreMenarcheConfirmed?: boolean;
        menstrualCycle?: {
            enabled?: boolean;
            baselineDay1: string;
            cycleDays: number;
        };
        pregnancy?: {
            active?: boolean;
            startedOn: string;
            durationDays?: number;
        };
        /**
         * v0.8.13.27: menopausal symptoms (Menopausal symptoms) from startedOn to endsOn (inclusive, YYYY-MM-DD). Only for the female
         * side at the reproductive or post_menopause stage; the prompt describes them only on the days in that range.
         */
        menopause?: {
            enabled?: boolean;
            startedOn: string;
            endsOn: string;
        };
        /**
         * v0.8.13.5: when menarche / spermarche happened (ISO-8601), recorded by the Character itself when the event
         * comes (puberty.ts). Kept only while the body is past it (female side reproductive or post_menopause; male side
         * post_spermarche); an editor cannot set or change it.
         */
        menarcheAt?: string;
        spermarcheAt?: string;
    };
};

/** Destinations this Independent Character connects to. Its own port comes from .env YAORI_CHARACTER_PORT. */
export type ServicePortsConfig = {
    akaneChat: number;
    llmActivity: number;
};

/** Sender side only; the online/offline timeout belongs to LLM Activity's own settings.json. */
export type LlmActivityConnectionConfig = {
    host: string;
    heartbeatIntervalMs: number;
};

export type IndependentCharacterInterfaceConfig = {
    protocol: string;
    instanceIdEnv: string;
    characterIdEnv: string;
    tokenEnv: string;
    akaneChatBaseUrlEnv: string;
};

/** config/settings.json: application settings plus service connection settings. LLM settings live in models.json. */
type SettingsFile = {
    version: 1;
    detailedLogs: boolean;
    /** T330: no item (the Character keeps no time zone of its own: time-zone.ts). */
    ui: Record<string, never>;
    ports: ServicePortsConfig;
    llmActivity: LlmActivityConnectionConfig;
    independentCharacterInterface: IndependentCharacterInterfaceConfig;
    /**
     * v0.8.13.27: the default AI model chosen in Akane Chat's settings ("" = none). Used instead of the Character's own
     * model while that one cannot be used (no API key for it or its provider disabled). Written by Akane Chat.
     */
    defaultModel?: string;
    // v0.8.18.11: defaultImageModel (v0.8.15.176 to 0.8.18.10) is gone: the image model is the AI model's (models.json
    // imageModel of each entry); Deploy moved it into the default AI model's entry of IC-Source's models.json.
};

// v0.8.15.19 (B27): no data/groups/groups.json any more. Its local groups were chats only in the mode without Akane
// Chat, which is gone; the group chats come from Akane Chat, and the Character's record of the groups it took part in
// is data/groups/group-membership-history.json (below).

export type FeatureConfig = {
    version: 1;
    /** Default false. When false, menstrual/pregnancy state is neither shown in UI nor injected into prompts. */
    reproductiveLifecycle: boolean;
    /** v0.8.13.6: Heaven's Door may fork a Human-type Character (male / female / 🌈) only when true. Default false. */
    humanFork?: boolean;
    /**
     * v0.8.23.18 (T130): when the AI service refuses the Character's remark for its content, it is made once more by a model of
     * another cultural sphere (model-router.ts). Default false; the file always has it (absent is an error, R10).
     */
    jurisdictionSwitch: boolean;
    /**
     * v0.8.23.21 (T130): the model that makes the remark once more (an ID of config/models.json, chosen in the AI model's
     * [Detailed settings]); null: the first model of another cultural sphere in the fallback order. The file always has it.
     */
    jurisdictionModel: string | null;
};

type MembershipInterval = { from: string; to?: string };
type MembershipFile = {
    version: 1;
    groups: Record<string, {
        title: string;
        members: Record<string, MembershipInterval[]>;
    }>;
};

type CharacterReproductiveConfig = NonNullable<CharacterConfig["reproductive"]>;
type CharacterMenstrualCycleConfig = NonNullable<CharacterReproductiveConfig["menstrualCycle"]>;
type CharacterPregnancyConfig = NonNullable<CharacterReproductiveConfig["pregnancy"]>;
type CharacterMenopauseConfig = NonNullable<CharacterReproductiveConfig["menopause"]>;
type SettingsUiConfig = SettingsFile["ui"];

const SETTINGS_FIELDS = {
    version: true, detailedLogs: true, ui: true,
    ports: true, llmActivity: true, independentCharacterInterface: true, defaultModel: true,
} satisfies Record<keyof SettingsFile, true>;
const SETTINGS_UI_FIELDS = {} satisfies Record<keyof SettingsUiConfig, true>;
const SETTINGS_PORTS_FIELDS = {
    akaneChat: true, llmActivity: true,
} satisfies Record<keyof ServicePortsConfig, true>;
const SETTINGS_LLM_ACTIVITY_FIELDS = {
    host: true, heartbeatIntervalMs: true,
} satisfies Record<keyof LlmActivityConnectionConfig, true>;
const SETTINGS_INDEPENDENT_CHARACTER_INTERFACE_FIELDS = {
    protocol: true, instanceIdEnv: true, characterIdEnv: true, tokenEnv: true, akaneChatBaseUrlEnv: true,
} satisfies Record<keyof IndependentCharacterInterfaceConfig, true>;
const FEATURES_FIELDS = { version: true, reproductiveLifecycle: true, humanFork: true, jurisdictionSwitch: true, jurisdictionModel: true } satisfies Record<keyof FeatureConfig, true>;
const CHARACTER_CARD_FIELDS = {
    version: true, enabled: true, id: true, birthDate: true, model: true, modelFollowsDefault: true, imageModel: true, cognition: true, // imageModel: v0.8.15.171; modelFollowsDefault: T339
    webSearch: true, cardSystemPrompt: true, cardPostHistoryInstructions: true, activeContextHover: true, cardGreetingChoice: true, typingSecondsPerCharacter: true, values: true, personas: true, producer: true, lineage: true, sex: true, preCyberizationSex: true, sexChanged: true, cyberization: true, syntheticSince: true, reproductive: true, // syntheticSince: v0.8.15.169
} satisfies Record<keyof CharacterCardYaoriConfig, true>;
const LINEAGE_FIELDS = { forkedFrom: true, forkedAt: true, sharedExperience: true, forkedFromName: true } satisfies Record<keyof CharacterLineageConfig, true>;
const REPRODUCTIVE_FIELDS = {
    stage: true, femaleStage: true, maleStage: true, adultPreMenarcheConfirmed: true, menstrualCycle: true, pregnancy: true, menopause: true,
    menarcheAt: true, spermarcheAt: true,
} satisfies Record<keyof CharacterReproductiveConfig, true>;
const MENSTRUAL_CYCLE_FIELDS = { enabled: true, baselineDay1: true, cycleDays: true } satisfies Record<keyof CharacterMenstrualCycleConfig, true>;
const PREGNANCY_FIELDS = { active: true, startedOn: true, durationDays: true } satisfies Record<keyof CharacterPregnancyConfig, true>;
const MENOPAUSE_FIELDS = { enabled: true, startedOn: true, endsOn: true } satisfies Record<keyof CharacterMenopauseConfig, true>;

const APP_CONFIG_DIR = path.resolve("config");
const CHARACTER_DIR = path.resolve("data/characters");
const GROUP_DIR = path.resolve("data/groups");
const SETTINGS_PATH = path.join(APP_CONFIG_DIR, "settings.json");
const MODELS_PATH = path.join(APP_CONFIG_DIR, "models.json");
const FEATURES_PATH = path.join(APP_CONFIG_DIR, "features.json");
const MEMBERSHIP_PATH = path.join(GROUP_DIR, "group-membership-history.json");

let settingsFile: SettingsFile;
let characterConfigs: CharacterConfig[] = [];
let modelsFile: ModelsFile;
let membershipFile: MembershipFile;
let featuresFile: FeatureConfig;
function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

function atomicWrite(filePath: string, value: unknown): void {
    mkdirSync(path.dirname(filePath), { recursive: true });
    // Unique temp name: two processes sharing a working directory (a doubled start, parallel tests) must not
    // overwrite each other's temp file and then fail the rename.
    const temp = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
    try {
        writeFileDurableSync(temp, `${JSON.stringify(value, null, 2)}\n`, "utf8");
        placeWrittenSync(temp, filePath);
    } catch (error) {
        rmSync(temp, { force: true });
        throw error;
    }
}

function readJson<T>(filePath: string): T {
    // Windows editors may save UTF-8 JSON with a BOM (U+FEFF); JSON.parse does not accept that marker.
    // v0.8.22.39 (R10): through the one entry (it takes the mark away). These files come with the Character: one that is not there is an error too.
    const text = storedText(filePath);
    if (text === null) throw new StoredDataError(filePath, "no such file");
    return parseJsonWithSource<T>(text, filePath);
}

function assertVersionOne(value: unknown, location: string): void {
    if (value !== 1) throw new Error(`${location}: version must be 1.`);
}

function validDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function validateCharacterCardSchema(raw: CharacterCardYaoriConfig, cardFile: string): void {
    const location = `data/characters/${cardFile} extensions.yaori`;
    assertKnownFields(raw, CHARACTER_CARD_FIELDS, location);
    assertVersionOne(raw.version, location);
    if (raw.enabled !== undefined && typeof raw.enabled !== "boolean") {
        throw new Error(`${location}.enabled must be a boolean.`);
    }
    if (raw.cognition !== undefined) assertKnownCognitionFields(raw.cognition, `${location}.cognition`); // v0.8.22.72: the one list (cognition.ts)
    if (raw.lineage !== undefined && raw.lineage !== null) assertKnownFields(raw.lineage, LINEAGE_FIELDS, `${location}.lineage`);
    if (raw.producer !== undefined) assertKnownFields(raw.producer, PRODUCER_FIELDS, `${location}.producer`);
    if (raw.reproductive !== undefined) {
        assertKnownFields(raw.reproductive, REPRODUCTIVE_FIELDS, `${location}.reproductive`);
        if (raw.reproductive.menstrualCycle !== undefined) {
            assertKnownFields(raw.reproductive.menstrualCycle, MENSTRUAL_CYCLE_FIELDS, `${location}.reproductive.menstrualCycle`);
        }
        if (raw.reproductive.pregnancy !== undefined) {
            assertKnownFields(raw.reproductive.pregnancy, PREGNANCY_FIELDS, `${location}.reproductive.pregnancy`);
        }
        if (raw.reproductive.menopause !== undefined) {
            assertKnownFields(raw.reproductive.menopause, MENOPAUSE_FIELDS, `${location}.reproductive.menopause`);
        }
    }
}

/** v0.8.13.27: menopausal symptoms — female side at reproductive / post_menopause only, valid dates, end ≥ start. */
function validatedMenopause(input: unknown, femaleStage: string | undefined): NonNullable<CharacterConfig["reproductive"]>["menopause"] {
    if (input === undefined || input === null) return undefined;
    if (typeof input !== "object" || Array.isArray(input)) throw new Error("reproductive.menopause must be an object.");
    if (femaleStage !== "reproductive" && femaleStage !== "post_menopause") {
        throw new Error("Menopausal symptoms can only be configured in the reproductive or post_menopause stage.");
    }
    const value = input as Record<string, unknown>;
    const { startedOn, endsOn } = menopauseDates(value);
    if (value.enabled !== undefined && typeof value.enabled !== "boolean") throw new Error("reproductive.menopause.enabled must be boolean.");
    return { enabled: value.enabled !== false, startedOn, endsOn };
}
/** T54 (R24, from validatedMenopause): its start and end, each a valid YYYY-MM-DD date and the end not before the start. */
function menopauseDates(value: Record<string, unknown>): { startedOn: string; endsOn: string } {
    const startedOn = String(value.startedOn ?? "").trim();
    const endsOn = String(value.endsOn ?? "").trim();
    if (!validDate(startedOn)) throw new Error("Menopause start date must be a valid YYYY-MM-DD date.");
    if (!validDate(endsOn)) throw new Error("Menopause end date must be a valid YYYY-MM-DD date.");
    if (endsOn < startedOn) throw new Error("Menopause end date must not be before its start date.");
    return { startedOn, endsOn };
}

/**
 * v0.8.19.72 (the ten most complex functions to a cyclomatic complexity of 20 or less): validateCharacter in parts, each
 * checking in the order and with the messages of 0.8.19.71's one function.
 */

/** v0.9.8 (T54): a field of a card as text without the spaces around it (absent: empty). */
function trimmedField(value: unknown): string { return String(value ?? "").trim(); }
/** v0.9.8 (T54): the card's file: only a PNG file's name inside data/characters/ (in the order and with the messages of before). */
function validateCardFile(cardFile: string): void {
    if (!cardFile || cardFile.length > 120 || cardFile.includes("/") || cardFile.includes("\\")) {
        throw new Error("Specify only a file name inside data/characters/ for the card image.");
    }
    if (!cardFile.toLowerCase().endsWith(".png")) throw new Error("The Character settings original is the PNG card. Specify a PNG file.");
}
/**
 * The id, name, card file, birth date and model of a card.
 * v0.9.8 (T54, R24: 16, by its parts): a field as text (trimmedField) and the card file's checks (validateCardFile) are their own.
 */
function validatedCharacterBasics(input: CharacterConfig): { id: string; name: string; cardFile: string; birthDate: string; modelId: string } {
    const id = trimmedField(input.id);
    const name = trimmedField(input.name);
    const cardFile = trimmedField(input.cardFile);
    const birthDate = trimmedField(input.birthDate);
    const model = trimmedField(input.model);
    validateId(id, "Character");
    validateName(name, "Character");
    validateCardFile(cardFile);
    if (birthDate && !validDate(birthDate)) throw new Error("Character birth date must be an existing date in YYYY-MM-DD format (or empty).");
    // v0.8.15.19 (B3): the card names its model by models.json id only (no matching by apiModel).
    const modelConfig = getModelConfig(model); // R13: the one look-up of a models.json id (a persona's model too: cardPersonas)
    if (!modelConfig) throw new Error(`Model ${model} does not exist in models.json (a card names a model by its id). Add the model and restart.`);
    // v0.8.18.11 (the AI model is the whole set, the image model included): the card's imageModel (v0.8.15.171 to
    // 0.8.18.10) is not read; Deploy moved it into the AI model's entry of models.json (imageModel), and the card loses it
    // when it is written next.
    return { id, name, cardFile, birthDate, modelId: modelConfig.id };
}

/** A body that was a prosthetic one: a prosthetic body, or a Synthetic that was one (syntheticSince). */
const wasProsthetic = (sex: string | undefined, syntheticSince: string | undefined): boolean => sex === "prosthetic" || (sex === "synthetic" && syntheticSince !== undefined);

/** The pre-cyberization sex and (v0.8.15.169: a Synthetic that was a Prosthetic keeps it as history) syntheticSince. */
function validatedCyberizationHistory(input: CharacterConfig, sex: string | undefined): { preCyberizationSex: string | undefined; syntheticSince: string | undefined } {
    const rawPreCyberizationSex = (input as { preCyberizationSex?: unknown }).preCyberizationSex;
    const preCyberizationSex = rawPreCyberizationSex === undefined || rawPreCyberizationSex === null || String(rawPreCyberizationSex).trim() === ""
        ? undefined
        : String(rawPreCyberizationSex).trim();
    if (preCyberizationSex !== undefined && !["male", "female", "diverse"].includes(preCyberizationSex)) {
        throw new Error("Pre-cyberization sex must be one of male / female / diverse.");
    }
    const syntheticSince = normalizeSyntheticSince((input as { syntheticSince?: unknown }).syntheticSince);
    if (syntheticSince !== undefined && sex !== "synthetic") throw new Error("syntheticSince can be set only for a Synthetic.");
    if (preCyberizationSex !== undefined && !wasProsthetic(sex, syntheticSince)) {
        throw new Error("Pre-cyberization sex can be set only for a prosthetic body (or a Synthetic that was one).");
    }
    return { preCyberizationSex, syntheticSince };
}

/** The switches of a card (webSearch and the three that are off by default). */
function validateCharacterSwitches(input: CharacterConfig): void {
    if (input.webSearch !== undefined && typeof input.webSearch !== "boolean") throw new Error("webSearch must be boolean.");
    for (const key of ["cardSystemPrompt", "cardPostHistoryInstructions", "activeContextHover", "cardGreetingChoice", "modelFollowsDefault"] as const) {
        if (input[key] !== undefined && typeof input[key] !== "boolean") throw new Error(`${key} must be boolean.`);
    }
}

/** The lineage of a fork (v0.8.15.21: it names its source by forkedFromName; the source's card is never loaded here). */
function validatedLineage(input: CharacterConfig, id: string, cardFile: string): CharacterConfig["lineage"] {
    if (!input.lineage) return undefined;
    const forkedFrom = String(input.lineage.forkedFrom ?? "").trim();
    validateId(forkedFrom, "Fork source Character");
    if (forkedFrom === id) throw new Error("A Character cannot be its own fork source.");
    const forkedAtRaw = String(input.lineage.forkedAt ?? "").trim();
    const forkedAtMs = new Date(forkedAtRaw).getTime();
    if (!forkedAtRaw || !Number.isFinite(forkedAtMs)) throw new Error("forkedAt must be a valid date and time.");
    const sharedExperience = input.lineage.sharedExperience !== false;
    const rawForkedFromName = (input.lineage as { forkedFromName?: unknown }).forkedFromName;
    if (rawForkedFromName !== undefined && typeof rawForkedFromName !== "string") throw new Error("lineage.forkedFromName must be a string.");
    const forkedFromName = typeof rawForkedFromName === "string" ? rawForkedFromName.trim() : "";
    if (!forkedFromName) throw new Error(`Character ${id} (${cardFile}) has no lineage.forkedFromName (the name of fork source ${forkedFrom}).`);
    if (forkedFromName.length > 80) throw new Error("forkedFromName must be at most 80 characters.");
    return { forkedFrom, forkedAt: new Date(forkedAtMs).toISOString(), sharedExperience, forkedFromName };
}

/** sexChanged (only true; never removed); a Character whose type was changed has no reproductive settings. */
function validatedSexChanged(input: CharacterConfig): boolean {
    const rawSexChanged = (input as { sexChanged?: unknown }).sexChanged;
    if (rawSexChanged !== undefined && rawSexChanged !== true) throw new Error("sexChanged can only be true (it is never removed).");
    const sexChanged = rawSexChanged === true;
    if (sexChanged && input.reproductive && Object.keys(input.reproductive).length > 0) {
        throw new Error("A Character whose type was changed has no reproductive function; reproductive settings are not allowed.");
    }
    return sexChanged;
}

/** A menstrual cycle's baseline day and length; `cycleMessage`: the message of a length outside 15 to 90 days. */
function validatedCycle(raw: { baselineDay1?: unknown; cycleDays?: unknown; enabled?: unknown }, cycleMessage: string): { enabled: boolean; baselineDay1: string; cycleDays: number } {
    const baselineDay1 = String(raw.baselineDay1 ?? "").trim();
    const cycleDays = Number(raw.cycleDays);
    if (!validDate(baselineDay1)) throw new Error("Menstrual baseline date must be a valid YYYY-MM-DD date.");
    if (!Number.isInteger(cycleDays) || cycleDays < 15 || cycleDays > 90) throw new Error(cycleMessage);
    return { enabled: raw.enabled !== false, baselineDay1, cycleDays };
}

/** An artificial body (prosthetic, synthetic): a cycle only. */
function artificialReproductive(r: CharacterReproductiveConfig): CharacterConfig["reproductive"] {
    if (r.pregnancy || r.menopause || r.stage || r.femaleStage || r.maleStage || r.adultPreMenarcheConfirmed !== undefined) {
        throw new Error("Artificial bodies support a cycle only; pregnancy and biological stages are not supported.");
    }
    return r.menstrualCycle ? { menstrualCycle: validatedCycle(r.menstrualCycle, "Cycle days must be between 15 and 90.") } : undefined;
}

/** The female side (female, or diverse's femaleStage): the cycle and the pregnancy, each only in the reproductive stage. */
function femaleCycleAndPregnancy(r: CharacterReproductiveConfig, stage: string | undefined, words: { cycle: string; pregnancy: string }): { menstrualCycle: CharacterMenstrualCycleConfig | undefined; pregnancy: CharacterPregnancyConfig | undefined } {
    let menstrualCycle: CharacterMenstrualCycleConfig | undefined;
    if (r.menstrualCycle) {
        if (stage !== "reproductive") throw new Error(words.cycle);
        menstrualCycle = validatedCycle(r.menstrualCycle, "Menstrual cycle must be an integer between 15 and 90 days.");
    }
    let pregnancy: CharacterPregnancyConfig | undefined;
    if (r.pregnancy) {
        if (stage !== "reproductive") throw new Error(words.pregnancy);
        const startedOn = String(r.pregnancy.startedOn ?? "").trim();
        const durationDays = r.pregnancy.durationDays === undefined ? 280 : Number(r.pregnancy.durationDays);
        if (!validDate(startedOn)) throw new Error("Pregnancy start date must be a valid YYYY-MM-DD date.");
        if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 500) throw new Error("Pregnancy duration must be an integer between 1 and 500 days.");
        pregnancy = { active: r.pregnancy.active === true, startedOn, durationDays };
    }
    return { menstrualCycle, pregnancy };
}

function validatedAdultPreMenarche(r: CharacterReproductiveConfig): boolean | undefined {
    const adultPreMenarcheConfirmed = r.adultPreMenarcheConfirmed;
    if (adultPreMenarcheConfirmed !== undefined && typeof adultPreMenarcheConfirmed !== "boolean") {
        throw new Error("reproductive.adultPreMenarcheConfirmed must be boolean.");
    }
    return adultPreMenarcheConfirmed;
}

/** The parts of the female side that are there (an empty one is left out). */
function femaleParts(stage: string | undefined, adultPreMenarcheConfirmed: boolean | undefined, parts: { menstrualCycle: CharacterMenstrualCycleConfig | undefined; pregnancy: CharacterPregnancyConfig | undefined; menopause: CharacterReproductiveConfig["menopause"] }): Partial<CharacterReproductiveConfig> {
    return {
        ...(stage === "pre_menarche" && adultPreMenarcheConfirmed === true ? { adultPreMenarcheConfirmed: true } : {}),
        ...(parts.menstrualCycle ? { menstrualCycle: parts.menstrualCycle } : {}),
        ...(parts.pregnancy ? { pregnancy: parts.pregnancy } : {}),
        ...(parts.menopause ? { menopause: parts.menopause } : {}),
    };
}

const FEMALE_STAGES: readonly string[] = ["pre_menarche", "reproductive", "post_menopause"];
const MALE_STAGES: readonly string[] = ["pre_spermarche", "post_spermarche"];

function femaleReproductive(r: CharacterReproductiveConfig): CharacterConfig["reproductive"] {
    const stage = r.stage;
    if (stage !== undefined && !FEMALE_STAGES.includes(stage)) throw new Error("reproductive.stage is invalid for sex=female.");
    const adultPreMenarcheConfirmed = validatedAdultPreMenarche(r);
    const parts = femaleCycleAndPregnancy(r, stage, { cycle: "Menstrual cycle can only be configured in reproductive stage.", pregnancy: "Pregnancy state can only be configured in reproductive stage." });
    const menopause = validatedMenopause(r.menopause, stage);
    return { ...(stage ? { stage } : {}), ...femaleParts(stage, adultPreMenarcheConfirmed, { ...parts, menopause }) } as CharacterReproductiveConfig;
}

function maleReproductive(r: CharacterReproductiveConfig): CharacterConfig["reproductive"] {
    const stage = r.stage;
    if (stage !== undefined && !MALE_STAGES.includes(stage)) throw new Error("reproductive.stage is invalid for sex=male.");
    if (r.menstrualCycle || r.pregnancy || r.menopause || r.adultPreMenarcheConfirmed !== undefined) {
        throw new Error("Female reproductive state cannot be configured for sex=male.");
    }
    return stage ? { stage } as CharacterReproductiveConfig : undefined;
}

function diverseReproductive(r: CharacterReproductiveConfig): CharacterConfig["reproductive"] {
    const femaleStage = r.femaleStage;
    const maleStage = r.maleStage;
    if (femaleStage !== undefined && !FEMALE_STAGES.includes(femaleStage)) throw new Error("reproductive.femaleStage is invalid for sex=diverse.");
    if (maleStage !== undefined && !MALE_STAGES.includes(maleStage)) throw new Error("reproductive.maleStage is invalid for sex=diverse.");
    const adultPreMenarcheConfirmed = validatedAdultPreMenarche(r);
    const parts = femaleCycleAndPregnancy(r, femaleStage, { cycle: "Menstrual cycle requires reproductive.femaleStage=reproductive.", pregnancy: "Pregnancy state requires reproductive.femaleStage=reproductive." });
    const menopause = validatedMenopause(r.menopause, femaleStage);
    return { ...(femaleStage ? { femaleStage } : {}), ...(maleStage ? { maleStage } : {}), ...femaleParts(femaleStage, adultPreMenarcheConfirmed, { ...parts, menopause }) } as CharacterReproductiveConfig;
}

/** The reproductive settings of a card by its type (v0.8.13.22: none while the type is not set or there is no birth date). */
function validatedReproductive(input: CharacterConfig, sex: string | undefined, birthDate: string): CharacterConfig["reproductive"] {
    const r = input.reproductive;
    if (!r) return undefined;
    if (sex === "ai" || sex === undefined) throw new Error("AI Characters cannot have a reproductive life stage.");
    if (sex === "unspecified") throw new Error("A Character whose type is not set has no reproductive settings.");
    if (!birthDate) throw new Error("A Character without a birth date has no reproductive settings.");
    if (sex === "prosthetic" || sex === "synthetic") return artificialReproductive(r);
    if (sex === "female") return femaleReproductive(r);
    if (sex === "male") return maleReproductive(r);
    return diverseReproductive(r);
}

/** v0.8.13.5: the menarche / spermarche records (validated: only with a body past the event). */
function withPubertyRecords(reproductive: CharacterConfig["reproductive"], sex: string | undefined, input: CharacterConfig): void {
    if (!reproductive || !sex || sex === "prosthetic" || sex === "synthetic" || sex === "ai") return;
    const femaleStage = sex === "female" ? reproductive.stage : sex === "diverse" ? reproductive.femaleStage : undefined;
    const maleStage = sex === "male" ? reproductive.stage : sex === "diverse" ? reproductive.maleStage : undefined;
    Object.assign(reproductive, validatedPubertyRecords(sex as CharacterSex, femaleStage, maleStage, input.reproductive));
}

/** The optional fields as stored: off and the default are stored as absent. */
function characterSwitchFields(input: CharacterConfig, typingSecondsPerCharacter: number | undefined): Partial<CharacterConfig> {
    return {
        ...(input.webSearch === undefined ? {} : { webSearch: input.webSearch }),
        // Off is the default and is stored as absent.
        ...(input.cardSystemPrompt === true ? { cardSystemPrompt: true } : {}),
        ...(input.cardPostHistoryInstructions === true ? { cardPostHistoryInstructions: true } : {}),
        ...(input.activeContextHover === true ? { activeContextHover: true } : {}),
        ...(input.cardGreetingChoice === true ? { cardGreetingChoice: true } : {}), // T280
        ...(input.modelFollowsDefault === true ? { modelFollowsDefault: true } : {}), // T339
        // The default (0.2 s) is stored as absent, so a Character without the setting keeps following the default.
        ...(typingSecondsPerCharacter !== undefined && typingSecondsPerCharacter !== DEFAULT_TYPING_SECONDS_PER_CHARACTER
            ? { typingSecondsPerCharacter } : {}),
    };
}
function characterBodyFields(parts: { sex: string | undefined; preCyberizationSex: string | undefined; sexChanged: boolean; cyberization: CharacterConfig["cyberization"]; syntheticSince: string | undefined; reproductive: CharacterConfig["reproductive"] }): Partial<CharacterConfig> {
    const { sex, preCyberizationSex, sexChanged, cyberization, syntheticSince, reproductive } = parts;
    return {
        ...(sex ? { sex: sex as CharacterConfig["sex"] } : {}),
        ...(preCyberizationSex ? { preCyberizationSex: preCyberizationSex as PreCyberizationSex } : {}),
        ...(sexChanged ? { sexChanged: true as const } : {}),
        ...(cyberization ? { cyberization } : {}),
        ...(syntheticSince ? { syntheticSince } : {}), // v0.8.15.169
        ...(reproductive && Object.keys(reproductive).length > 0 ? { reproductive } : {}),
    };
}

function validateCharacter(input: CharacterConfig): CharacterConfig {
    const { id, name, cardFile, birthDate, modelId } = validatedCharacterBasics(input);
    // v0.8.15.19 (B2): every card has its type ("unspecified" when not decided); a card without one is an error.
    // v0.8.15.26: the one check of cognition.ts (also for a missing type), naming the card.
    const sex = characterType(input.sex, `Character ${String(input.id)} (${cardFile})`);
    const { preCyberizationSex, syntheticSince } = validatedCyberizationHistory(input, sex);
    const cognition = normalizeCognitionOverrides(sex, input.cognition);
    validateCharacterSwitches(input);
    const typingSecondsPerCharacter = normalizeTypingSecondsPerCharacter(input.typingSecondsPerCharacter);
    const lineage = validatedLineage(input, id, cardFile);
    const producer = normalizeCharacterProducer((input as { producer?: unknown }).producer);
    const cyberization = normalizeCyberizationRecord((input as { cyberization?: unknown }).cyberization);
    if (cyberization && !wasProsthetic(sex, syntheticSince)) throw new Error("A cyberization record can be set only for a prosthetic body (or a Synthetic that was one).");
    const sexChanged = validatedSexChanged(input);
    const reproductive = validatedReproductive(input, sex, birthDate);
    withPubertyRecords(reproductive, sex, input);
    return {
        id,
        name,
        cardFile,
        ...(birthDate ? { birthDate } : {}),
        model: modelId,
        ...(cognition ? { cognition } : {}),
        ...characterSwitchFields(input, typingSecondsPerCharacter),
        ...valuesField(input.values),
        ...cardPersonas(input, id, sex),
        ...(producer ? { producer } : {}),
        ...(lineage ? { lineage } : {}),
        ...characterBodyFields({ sex, preCyberizationSex, sexChanged, cyberization, syntheticSince, reproductive }),
    };
}

/** T132: the personas of the card, checked as its other fields are (persona.ts; a persona's AI model as the card's own: by its models.json id). */
function cardPersonas(input: CharacterConfig, id: string, sex: string | undefined): Pick<CharacterConfig, "personas"> {
    const personas = validatedPersonas(input.personas, { id, sex }, (model) => getModelConfig(model) !== undefined, `data/characters/${input.cardFile} extensions.yaori`);
    return personas ? { personas } : {};
}

function characterCardPath(cardFile: string): string {
    const filePath = path.resolve(CHARACTER_DIR, cardFile);
    if (!filePath.startsWith(CHARACTER_DIR + path.sep)) throw new Error("Invalid character card path.");
    return filePath;
}

function toCardConfig(character: CharacterConfig): CharacterCardYaoriConfig {
    return {
        version: 1,
        enabled: true,
        id: character.id,
        ...(character.birthDate ? { birthDate: character.birthDate } : {}),
        model: character.model,
        ...(character.cognition ? { cognition: { ...character.cognition } } : {}),
        ...(character.webSearch === undefined ? {} : { webSearch: character.webSearch }),
        ...(character.cardSystemPrompt ? { cardSystemPrompt: true } : {}),
        ...(character.cardPostHistoryInstructions ? { cardPostHistoryInstructions: true } : {}),
        ...(character.activeContextHover ? { activeContextHover: true } : {}),
        ...(character.cardGreetingChoice ? { cardGreetingChoice: true } : {}), // T280
        ...(character.modelFollowsDefault ? { modelFollowsDefault: true } : {}), // T339
        ...(character.typingSecondsPerCharacter !== undefined ? { typingSecondsPerCharacter: character.typingSecondsPerCharacter } : {}),
        ...valuesField(character.values),
        ...(character.personas ? { personas: structuredClone(character.personas) } : {}),
        ...(character.producer ? { producer: { ...character.producer } } : {}),
        ...(character.lineage ? { lineage: structuredClone(character.lineage) } : {}),
        ...cardBodyConfig(character),
    };
}

/** v0.8.19.227 (from toCardConfig, complexity rule B): the type and the body's settings and history as the card stores them. */
function cardBodyConfig(character: CharacterConfig): Partial<CharacterCardYaoriConfig> {
    return {
        ...(character.sex ? { sex: character.sex } : {}),
        ...(character.preCyberizationSex ? { preCyberizationSex: character.preCyberizationSex } : {}),
        ...(character.sexChanged ? { sexChanged: true } : {}),
        ...(character.cyberization ? { cyberization: { ...character.cyberization } } : {}),
        ...(character.syntheticSince ? { syntheticSince: character.syntheticSince } : {}), // v0.8.15.169
        ...(character.reproductive ? { reproductive: structuredClone(character.reproductive) } : {}),
    };
}

/**
 * v0.8.15.26: this Character's own card as its configuration. A card without Yaori settings or a disabled one is an
 * error naming the file (it is the only card the Character reads, so nothing is skipped).
 */
function fromCardConfig(cardFile: string): CharacterConfig {
    const card = requiredCharacterCard(characterCardPath(cardFile)); // v0.8.22.37 (R10): the one reader of a card as stored data
    const raw = card.yaoriConfig;
    if (!raw) throw new Error(`data/characters/${cardFile} has no Yaori settings (extensions.yaori).`);
    validateCharacterCardSchema(raw, cardFile);
    if (raw.enabled === false) throw new Error(`data/characters/${cardFile} is disabled (extensions.yaori.enabled is false).`);
    return validateCharacter({
        id: raw.id,
        name: card.name,
        cardFile,
        birthDate: raw.birthDate,
        model: raw.model,
        webSearch: raw.webSearch,
        cardSystemPrompt: raw.cardSystemPrompt,
        cardPostHistoryInstructions: raw.cardPostHistoryInstructions,
        activeContextHover: raw.activeContextHover,
        cardGreetingChoice: raw.cardGreetingChoice, // T280
        modelFollowsDefault: raw.modelFollowsDefault, // T339
        typingSecondsPerCharacter: raw.typingSecondsPerCharacter,
        values: raw.values,
        ...(raw.personas !== undefined ? { personas: raw.personas } : {}),
        // v0.8.15.26: normalized (strictly) by validateCharacter after the type is checked; normalizing it here first
        // checked the type without naming the card.
        cognition: raw.cognition,
        ...(raw.producer !== undefined ? { producer: raw.producer } : {}),
        lineage: raw.lineage,
        sex: raw.sex,
        preCyberizationSex: raw.preCyberizationSex,
        ...(raw.sexChanged !== undefined ? { sexChanged: raw.sexChanged as true } : {}),
        ...(raw.cyberization !== undefined ? { cyberization: raw.cyberization as CyberizationRecord } : {}),
        ...(raw.syntheticSince !== undefined ? { syntheticSince: raw.syntheticSince } : {}), // v0.8.15.169
        reproductive: raw.reproductive,
    });
}

/** v0.8.15.26: the file name of a Character's own card: data/characters/<its Character ID>.png. */
function ownCardFile(characterId: string): string {
    return `${characterId}.png`;
}

/**
 * v0.8.15.26: the only card a Character reads is its own, data/characters/<own Character ID>.png (the ID from its .env,
 * ownCharacterId); no other file in data/characters is opened (characterCardsNotOwnedBy lists them by name). The list
 * holds at most this one Character (CharacterConfig[] is kept because CHARACTERS and the memory modules take a list).
 * - Without a Character ID (a tool or test that loads the modules without one) no card is read. The server does not
 *   start without the ID (independent-character-handshake.ts names the missing variable).
 * - Without the own card no Character is loaded and the server does not start ("Character <ID> is not configured in this
 *   Character folder.", independent-character-handshake.ts). Reading does not create the folder (v0.8.15.19).
 * - An own card that cannot be read, is not a valid Yaori card, is disabled or names another ID is an error naming it.
 */
function loadOwnCharacter(): CharacterConfig[] {
    const characterId = ownCharacterId();
    if (!characterId) return [];
    const cardFile = ownCardFile(characterId);
    if (!existsSync(characterCardPath(cardFile))) return [];
    let character: CharacterConfig;
    try { character = fromCardConfig(cardFile); }
    catch (error) {
        passStoredDataError(error); // v0.8.22.37: a card that cannot be read is the error of stored data, which names the file
        throw new Error(`This Character's own card data/characters/${cardFile} could not be loaded: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (character.id !== characterId) {
        throw new Error(`data/characters/${cardFile} is the card of Character ${character.id}, not of this Character (${characterId}).`);
    }
    return [character];
}

/**
 * v0.8.15.19 (B28): a Character's folder holds only its own card; the Character does not start while data/characters
 * holds anything else (it is moved out by the migration tool, never ignored or loaded). v0.8.15.26: listed by
 * file name only — every PNG whose name is not <own Character ID>.png. None of them is opened (they are not this
 * Character's to read).
 */
export function characterCardsNotOwnedBy(characterId: string): string[] {
    let names: string[];
    try { names = readdirSync(CHARACTER_DIR); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
    const own = ownCardFile(characterId);
    return names.filter((name: string) => name.toLowerCase().endsWith(".png") && name !== own).sort();
}


const ENV_NAME_PATTERN = /^[A-Z][A-Z0-9_]{1,79}$/u;

function requirePort(value: unknown, location: string): number {
    if (!Number.isInteger(value) || Number(value) < 1 || Number(value) > 65535) {
        throw new Error(`${location}: must be an integer from 1 to 65535.`);
    }
    return Number(value);
}

function requirePositiveInteger(value: unknown, location: string): number {
    if (!Number.isInteger(value) || Number(value) < 1) throw new Error(`${location}: must be a positive integer.`);
    return Number(value);
}

function requireEnvName(value: unknown, location: string): string {
    const name = typeof value === "string" ? value.trim() : "";
    if (!ENV_NAME_PATTERN.test(name)) throw new Error(`${location}: invalid environment variable name.`);
    return name;
}

function validatePorts(input: ServicePortsConfig): ServicePortsConfig {
    const location = "config/settings.json ports";
    assertKnownFields(input, SETTINGS_PORTS_FIELDS, location);
    const ports: ServicePortsConfig = {
        akaneChat: requirePort(input.akaneChat, `${location}.akaneChat`),
        llmActivity: requirePort(input.llmActivity, `${location}.llmActivity`),
    };
    if (new Set(Object.values(ports)).size !== Object.keys(ports).length) {
        throw new Error(`${location}: duplicate port numbers.`);
    }
    return ports;
}

function validateLlmActivityConnection(input: LlmActivityConnectionConfig): LlmActivityConnectionConfig {
    const location = "config/settings.json llmActivity";
    assertKnownFields(input, SETTINGS_LLM_ACTIVITY_FIELDS, location);
    const host = typeof input.host === "string" ? input.host.trim() : "";
    if (!host) throw new Error(`${location}.host: must not be empty.`);
    const heartbeatIntervalMs = requirePositiveInteger(input.heartbeatIntervalMs, `${location}.heartbeatIntervalMs`);
    return { host, heartbeatIntervalMs };
}

function validateIndependentCharacterInterface(input: IndependentCharacterInterfaceConfig): IndependentCharacterInterfaceConfig {
    const location = "config/settings.json independentCharacterInterface";
    assertKnownFields(input, SETTINGS_INDEPENDENT_CHARACTER_INTERFACE_FIELDS, location);
    if (input.protocol !== YAORI_INDEPENDENT_CHARACTER_PROTOCOL) {
        throw new Error(`${location}.protocol: must be ${YAORI_INDEPENDENT_CHARACTER_PROTOCOL}.`);
    }
    const value: IndependentCharacterInterfaceConfig = {
        protocol: YAORI_INDEPENDENT_CHARACTER_PROTOCOL,
        instanceIdEnv: requireEnvName(input.instanceIdEnv, `${location}.instanceIdEnv`),
        characterIdEnv: requireEnvName(input.characterIdEnv, `${location}.characterIdEnv`),
        tokenEnv: requireEnvName(input.tokenEnv, `${location}.tokenEnv`),
        akaneChatBaseUrlEnv: requireEnvName(input.akaneChatBaseUrlEnv, `${location}.akaneChatBaseUrlEnv`),
    };
    const names = [value.instanceIdEnv, value.characterIdEnv, value.tokenEnv, value.akaneChatBaseUrlEnv];
    if (new Set(names).size !== names.length) throw new Error(`${location}: duplicate environment variable names.`);
    return value;
}

function validateSettings(input: SettingsFile): SettingsFile {
    assertKnownFields(input, SETTINGS_FIELDS, "config/settings.json");
    assertVersionOne(input.version, "config/settings.json");
    // v0.8.15.19: activeUserId and ui.locale are not settings of a Character any more (USERs come only from Akane Chat;
    // the Character shows no screen): a file that still has them is an error naming it (unknown key), never ignored.
    assertKnownFields(input.ui, SETTINGS_UI_FIELDS, "config/settings.json ui");
    if (typeof input?.detailedLogs !== "boolean") throw new Error("settings.json detailedLogs is invalid.");
    if (input.defaultModel !== undefined && (typeof input.defaultModel !== "string" || input.defaultModel.length > DEFAULT_MODEL_ID_CHARS)) throw new Error("settings.json defaultModel must be a model ID (or empty).");
    return {
        version: 1,
        detailedLogs: input.detailedLogs,
        ui: {},
        ports: validatePorts(input.ports),
        llmActivity: validateLlmActivityConnection(input.llmActivity),
        independentCharacterInterface: validateIndependentCharacterInterface(input.independentCharacterInterface),
        ...(input.defaultModel !== undefined ? { defaultModel: input.defaultModel.trim() } : {}),
    };
}

/**
 * The default AI model or the AI models of the configuration changed while this Character runs (the default AI model it
 * took, the AI models it was given): the one who made something from them at the start is told, and makes it again
 * (server.ts: the model it talks with and that model's route). The image models are read at each picture, the settings
 * of an AI model and the Embedding models are taken at the next start: they tell nothing here.
 * T339: `followed` is this Character's ID when its own AI model changed with it (followDefaultModel): then what follows a
 * change of its own settings is done too.
 */
let configurationChanged: (followed?: string) => void = () => {};
export function whenConfigurationChanges(told: (followed?: string) => void): void { configurationChanged = told; }

/** v0.8.13.27: Akane Chat's default AI model ("" when none is chosen). */
export function getDefaultModelSetting(): string { return settingsFile?.defaultModel ?? ""; }
/** The longest ID a default AI model may have: the one line of the settings' check (validateSettings), of the management IF and of the waiting request. */
const DEFAULT_MODEL_ID_CHARS = 120;
const isDefaultModelId = (value: unknown): value is string => typeof value === "string" && value.trim().length <= DEFAULT_MODEL_ID_CHARS;
/**
 * v0.8.22.51 (R01: Akane Chat wrote `defaultModel` into every registered Character's config/settings.json itself, running
 * or not): the default AI model of Akane Chat's settings, taken by the Character. It writes its own config/settings.json
 * (the other keys and their order as they are; the whole file passes the settings' check first) and uses the value from
 * now on. Asked through the management IF while it runs (PUT default-model), or by a request waiting in its folder
 * (PENDING_DEFAULT_MODEL_FILE) at its start.
 * The AI models it was given meanwhile are taken first (the model chosen may be one of them: made and chosen at once, before
 * any screen asked about the AI models); what was made from the configuration is made again once, for both.
 */
export function saveOwnDefaultModel(model: unknown): { model: string } {
    if (!isDefaultModelId(model)) throw new ModelDetailsError(400, "model must be a model ID (or empty).");
    const next = ownSettingsWith(model.trim());
    const given = takePendingCustomModels();
    try {
        atomicWrite(SETTINGS_PATH, next.stored);
        settingsFile = next.checked;
        // a request that still waits (left when this Character could not be asked) is older than this choice: it is not applied over it
        rmSync(path.resolve(PENDING_DEFAULT_MODEL_FILE), { force: true });
    } catch (error) {
        if (given) configurationChanged(); // the choice was not saved, the AI models given were taken
        throw error;
    }
    configurationChanged(followDefaultModel()?.id); // T339: a Character that follows the default AI model takes it now
    return { model: model.trim() };
}
/**
 * T339: a Character whose card says that its AI model follows the default AI model of the settings (modelFollowsDefault: the
 * editor's [Auto] of Cognition / Memory) takes that model as its own, through the save of its own settings (upsertCharacter).
 * Called when the default changes while it runs (saveOwnDefaultModel), at its start (loadConfiguration: a default that
 * changed while it was stopped, a switch set while it was stopped) and after a save of its settings (the switch turned on).
 * Nothing changes without the switch, while no default is chosen (""), for a default that is not an AI model of its
 * models.json, and when it has that model already. Returns the Character's settings when its model changed.
 * A card that could not be written is an error in the log; the model stays as it was.
 */
export function followDefaultModel(): CharacterConfig | null {
    const character = characterConfigs[0];
    const model = getDefaultModelSetting().trim();
    if (!character?.modelFollowsDefault || !model || model === character.model || !getModelConfig(model)) return null;
    let followed: CharacterConfig;
    try { followed = upsertCharacter({ ...character, model }, character.id); }
    catch (error) {
        console.error(`[ERROR] [Model] ${character.name}: the default AI model of the settings (${model}) could not be taken: ${error instanceof Error ? error.message : String(error)}`);
        return null;
    }
    console.log(`[Model] ${character.name}: AI model set to ${model} (it follows the default AI model of the settings).`);
    return followed;
}
/** The Character's own settings as they are stored, with the default AI model: what is written (the keys and their order kept), and the same after the settings' check. */
function ownSettingsWith(model: string): { stored: SettingsFile; checked: SettingsFile } {
    const stored = { ...readJson<SettingsFile>(SETTINGS_PATH), defaultModel: model };
    return { stored, checked: validateSettings(stored) };
}
/** v0.8.22.51: Akane Chat's request, left in the folder of a Character that was not connected, to take the default AI model at its next start. */
export const PENDING_DEFAULT_MODEL_FILE = "character-pending-default-model.json";
/** The request as Akane Chat writes it (default-model.ts): its version, and a model that is an ID the settings take. */
const STORED_PENDING_DEFAULT_MODEL = storedShape<{ schemaVersion: 1; model: string }>({ schemaVersion: storedOneOf(1), model: (value, where) => (isDefaultModelId(value) ? null : storedProblem(where, "not a model ID the settings take")) });
/**
 * v0.8.22.51: the waiting request, applied by the Character itself at its start and then removed. One that cannot be read,
 * or is not such a request (its version, a model that is no ID the settings take), is an error naming the file, and it
 * stays (waitingRequest); the Character's own settings that cannot be read are their own error, as at every start. Read and
 * checked, and the settings could not be written: an error in the log, the settings as they were, and the request kept for
 * the next start.
 */
function applyPendingDefaultModel(): void {
    const request = waitingRequest(PENDING_DEFAULT_MODEL_FILE, STORED_PENDING_DEFAULT_MODEL);
    if (!request) return;
    const model = request.model.trim(), next = ownSettingsWith(model);
    try { atomicWrite(SETTINGS_PATH, next.stored); }
    catch (error) {
        console.error(`[ERROR] [Model] ${PENDING_DEFAULT_MODEL_FILE} could not be applied: the settings could not be written (${error instanceof Error ? error.message : String(error)}); the default AI model of the settings is as it was, and the request is kept for the next start.`);
        return;
    }
    settingsFile = next.checked;
    rmSync(path.resolve(PENDING_DEFAULT_MODEL_FILE), { force: true });
    console.log(`[Model] the default AI model of Akane Chat's settings was taken: ${model || "(none)"}.`);
}

/**
 * v0.8.13.27: Akane Chat's "set for all Characters" while this Character was stopped: a request file the Character
 * applies itself on start (its own card, through its own settings path), then removes. A model this Character does not
 * know is left as it is.
 */
export const PENDING_MODEL_FILE = "character-pending-model.json";

/**
 * v0.8.15.75: Akane Chat's "set for all Characters" hands every Character the settings of the
 * default AI model's entry ([Detailed settings] in the settings, model-capabilities.ts EDITABLE_MODEL_FIELDS), as a request it
 * applies itself on its next start (also when it was running then: models.json is read at the start only).
 * v0.8.15.77: the character editor's [Detailed settings] saves into the same request (management model-details), which holds the
 * settings of several models (model-entry.ts, version 2). Each entry's fields replace those of the entry with the same
 * ID in its own models.json (a field given as null is removed); the result is checked whole (validateModels) and
 * written only when it passes — all entries or none. A request that cannot be applied is an [ERROR] and the models.json
 * stays as it was. A request that was read is removed either way (v0.8.22.30: one that cannot be read, or is not such a
 * request, is an error naming the file, and it stays).
 */
function applyPendingModelEntry(raw: ModelsFile): ModelsFile {
    const file = path.resolve(PENDING_MODEL_ENTRY_FILE);
    // v0.8.22.30 (R10): read before anything is applied or removed (waitingRequest): a request that cannot be read is an
    // error naming the file, and it stays. "Removed either way" is for a request that was read.
    const entries = waitingRequest(PENDING_MODEL_ENTRY_FILE, parsePendingEntries);
    if (!entries) return raw;
    try {
        const next = withPendingEntries(raw as unknown as RawModels, entries) as unknown as ModelsFile;
        // v0.8.19.1: a request that passed stays when models.json could not be written, and is applied the next time (as
        // applyPendingCustomModels; until v0.8.19.0 it was removed then too and the setting was lost).
        try { atomicWrite(MODELS_PATH, next); }
        catch (error) {
            console.error(`[ERROR] [Model] ${PENDING_MODEL_ENTRY_FILE} passed, but models.json could not be written (${error instanceof Error ? error.message : String(error)}); models.json was not changed and the request is kept for the next time.`);
            return raw;
        }
        rmSync(file, { force: true });
        console.log(`[Model] the settings of ${entries.map((entry) => entry.model).join(", ") || "(none)"} were applied to models.json (AI model Details).`);
        return next;
    } catch (error) {
        console.error(`[ERROR] [Model] ${PENDING_MODEL_ENTRY_FILE} could not be applied (${error instanceof Error ? error.message : String(error)}); models.json was not changed.`);
        rmSync(file, { force: true });
        return raw;
    }
}
/**
 * v0.8.15.77 (asked for in v0.8.15.75): the character editor's [Detailed settings] (management model-details). It
 * reads this Character's own models.json with what is already waiting in the request (the settings saved since the
 * start), and saves into the request — never into models.json while running: the settings are taken from the next start
 *. Akane Chat only forwards (a Character's folder is written by the Character).
 */
function pendingModelEntries(): PendingModelEntry[] {
    let entries: PendingModelEntry[] | null;
    try { entries = waitingRequest(PENDING_MODEL_ENTRY_FILE, parsePendingEntries); } // v0.8.22.30: the one read of a request
    catch (error) { throw new ModelDetailsError(500, `${PENDING_MODEL_ENTRY_FILE} cannot be read (${error instanceof Error ? error.message : String(error)}).`); }
    return entries === null ? [] : entries;
}
export function ownModelDetails(modelId: string): ModelDetails & { pending: boolean } {
    adoptPendingCustomModels(); // v0.8.18.11
    const raw = readJson<RawModels>(MODELS_PATH);
    const entries = pendingModelEntries();
    return { ...detailsOf(entries.length ? withPendingEntries(raw, entries) : raw, modelId), pending: entries.some((entry) => entry.model === modelId) };
}
export function saveOwnModelDetails(modelId: string, fields: Record<string, unknown>): ModelDetails & { pending: boolean } {
    if (!fields || typeof fields !== "object" || Array.isArray(fields)) throw new ModelDetailsError(400, "The settings must be an object.");
    const raw = readJson<RawModels>(MODELS_PATH);
    const { entries, applied } = savePending(raw, pendingModelEntries(), modelId, fields); // v0.8.15.105: built and checked once
    atomicWrite(path.resolve(PENDING_MODEL_ENTRY_FILE), { schemaVersion: PENDING_MODEL_ENTRY_SCHEMA, entries });
    console.log(`[Model] the settings of ${modelId} were saved; they are applied to models.json on the next start (AI model Details).`);
    return { ...detailsOf(applied, modelId), pending: true };
}

/** The request as Akane Chat's "set for all Characters" writes it (default-model.ts). */
const STORED_PENDING_MODEL = storedShape<{ schemaVersion: 1; model: string }>({ schemaVersion: storedOneOf(1), model: "string" });
function applyPendingModel(): void {
    const file = path.resolve(PENDING_MODEL_FILE);
    // v0.8.15.26: its own card is the only one loaded. Without it (no Character ID or no card: the server does not start)
    // the request is kept for the Character.
    const character = characterConfigs[0];
    if (!character) return;
    // v0.8.22.30 (R10): read before it is applied or removed (waitingRequest), as Akane Chat writes it: a request that cannot
    // be read, or is not such a request, is an error naming the file, and it stays. Removed is a request that was read:
    // applied, or naming an AI model this Character's models.json does not have.
    const request = waitingRequest(PENDING_MODEL_FILE, STORED_PENDING_MODEL);
    if (!request) return;
    try {
        const model = request.model.trim();
        // v0.8.15.47: a request that cannot be applied is an error in the log, not a warning.
        if (!model || !getModelConfig(model)) console.error(`[Model] ${PENDING_MODEL_FILE}: model ${model || "(none)"} is not in models.json; the default AI model was not applied.`);
        else if (character.model !== model) {
            // v0.8.18.11: the image model is the AI model's (its entry, set with the entry's settings), not the request's.
            upsertCharacter({ ...character, model }, character.id);
            console.log(`[Model] ${character.name}: AI model set to ${model} (Akane Chat's "set for all Characters").`);
        }
    } catch (error) {
        console.error(`[Model] ${PENDING_MODEL_FILE} could not be applied (the default AI model was not set): ${error instanceof Error ? error.message : String(error)}`);
    } finally {
        rmSync(file, { force: true });
    }
}

/**
 * v0.8.15.125 (the Embedding model is chosen in the AI model's details too, so that a local LLM can be chosen once it is ready): the Character's Embedding model, chosen in the character editor's [Detailed settings]
 * (management embedding). One choice for the whole Character: Long-term Memory and Research results (Semantic Knowledge)
 * both take it. Like the AI model's details it is saved into a request (character-pending-embedding.json) and applied
 * to its own models.json at the next start (models.json is read at the start only). A memory keeps a vector per kind
 * (OpenAI, Gemini, local), so after a change the new kind is made for every memory in turn and the old kind stays.
 * v0.8.15.127: several at once (`choices`). v0.8.15.131: semanticKnowledge.additionalEmbeddings too.
 * v0.8.15.135: what a choice means lives in embedding-choice.ts, which Akane Chat ships too (its settings' [Detailed settings]
 * writes IC-Source's models.json and the request file with the same code).
 */
export { PENDING_EMBEDDING_FILE, PENDING_EMBEDDING_SCHEMA, type EmbeddingChange } from "./embedding-choice.ts";

/**
 * v0.8.15.174 (a local image server set up and checked in the AI model's details, as the other local LLMs are):
 * the local image servers of models.json imageModels (image-server-choice.ts), shown and saved in [Detailed settings]; saved into a
 * request (character-pending-image-models.json) applied to models.json at the next start, like the Embedding models.
 */
export { PENDING_IMAGE_MODELS_FILE, PENDING_IMAGE_MODELS_SCHEMA } from "./image-server-choice.ts";
function pendingImageModels(): PendingImageModels | null {
    return waitingRequest(PENDING_IMAGE_MODELS_FILE, parsePendingImageModels); // v0.8.22.30 (R10): the one read of a request
}
/** At the start: the request written into models.json, checked whole; a request that was read is removed either way (v0.8.22.30: one that cannot be read is an error, and stays). */
function applyPendingImageModels(raw: ModelsFile): ModelsFile {
    const file = path.resolve(PENDING_IMAGE_MODELS_FILE);
    const pending = pendingImageModels(); // v0.8.22.30 (R10): before the try: one that cannot be read is an error, and it stays
    if (!pending) return raw;
    try {
        const next = withImageModelsChange(raw, pending);
        // v0.8.19.1: a request that passed stays when models.json could not be written, and is applied the next time (as
        // applyPendingCustomModels; until v0.8.19.0 it was removed then too and the setting was lost).
        try { atomicWrite(MODELS_PATH, next); }
        catch (error) {
            console.error(`[ERROR] [ImageModels] ${PENDING_IMAGE_MODELS_FILE} passed, but models.json could not be written (${error instanceof Error ? error.message : String(error)}); models.json was not changed and the request is kept for the next time.`);
            return raw;
        }
        rmSync(file, { force: true });
        console.log(`[ImageModels] the local image servers were set in models.json (${pending.local.map((item) => item.id).join(", ") || "none"}) (Details).`);
        return next;
    } catch (error) {
        console.error(`[ERROR] [ImageModels] ${PENDING_IMAGE_MODELS_FILE} could not be applied (${error instanceof Error ? error.message : String(error)}); models.json was not changed.`);
        rmSync(file, { force: true });
        return raw;
    }
}
/**
 * v0.8.18.8 ("Image model local-z-image-turbo does not exist in this Character's models.json imageModels."):
 * a request for the next start that waits while the Character runs (Akane Chat's "Set for all Characters", or one written
 * by Heaven's Door just before it started) is adopted at once when the Details ask about the image models, as a change it
 * is asked for itself is (saveOwnImageModels): the screens offered the servers of that request, and choosing one was refused
 * because models.json did not have it yet. Applied as at the start (checked whole; a request that
 * was read is dropped either way; v0.8.22.30: one that cannot be read is an error for the one who asked, and it stays).
 */
export function adoptPendingImageModels(): void {
    if (!existsSync(path.resolve(PENDING_IMAGE_MODELS_FILE))) return;
    modelsFile = validateModels(applyPendingImageModels(modelsFile));
}
/** What [Detailed settings] shows: the local image servers of models.json and the request saved for the next start. */
export type OwnImageModels = { current: ImageModelsView; pending: ImageModelsView | null };
export function ownImageModels(): OwnImageModels {
    adoptPendingImageModels(); // v0.8.18.8
    let pending: PendingImageModels | null = null;
    try { pending = pendingImageModels(); } catch (error) { throw new ModelDetailsError(500, error instanceof Error ? error.message : String(error)); }
    let pendingView: ImageModelsView | null = null;
    if (pending) { try { pendingView = imageModelsView(withImageModelsChange(modelsFile, pending)); } catch { pendingView = null; } }
    return { current: imageModelsView(modelsFile), pending: pendingView };
}
/**
 * v0.8.15.176 (the image model must be selectable, cloud or local, from every place that has the AI model's
 * Details): the Character is the one writer of its models.json, so a change it is asked for itself (Akane Chat's relay of
 * its management API) is written at once, checked whole, and used from the next picture — no request for the next start
 * (174 wrote the request; Heaven's Door, outside the process, still writes one, applied at the start). A request waiting
 * from Heaven's Door is dropped: the file now holds the newer choice.
 */
export function saveOwnImageModels(input: Record<string, unknown>): OwnImageModels {
    const change = imageModelsChangeOf(modelsFile, input);
    const next = withImageModelsChange(modelsFile, change);
    atomicWrite(MODELS_PATH, next);
    modelsFile = next;
    rmSync(path.resolve(PENDING_IMAGE_MODELS_FILE), { force: true });
    console.log(`[ImageModels] the local image servers were written to models.json (${change.local.map((item) => `${item.id} ${item.baseUrl}`).join(", ") || "none"}) (Details).`);
    return ownImageModels();
}

/** v0.8.15.176: one image model as the Details list shows it. */
export type ImageModelOption = { id: string; label: string; provider: string; model: string; size: string; pricing?: ModelPricing }; // v0.8.19.133: pricing
/** v0.8.19.133 (the image models' prices in the Details): an entry's price, when it has one. */
function pricedOf(entry: { pricing?: ModelPricing }): { pricing?: ModelPricing } { return entry.pricing ? { pricing: entry.pricing } : {}; }

/**
 * The image models this Character can use now (a cloud one with its key, a local one with its URL). v0.8.18.11: which one
 * an AI model uses is that AI model's (its entry's imageModel, a field of the Details); `current` is gone with the card's.
 */
export type OwnImageModel = { options: ImageModelOption[] };
export function ownImageModel(): OwnImageModel {
    adoptPendingImageModels(); // v0.8.18.8
    const character = characterConfigs[0];
    if (!character) throw new ModelDetailsError(500, "This Character's own card is not loaded.");
    const usable = imageModelUsable(character.id, character.name);
    const options = (modelsFile.imageModels ?? []).filter(usable).map((entry) => ({ id: entry.id, label: entry.provider === "local" ? localModelLabel(entry.label, entry.baseUrl) : entry.label /* v0.8.19.31 */, provider: entry.provider, model: entry.model, size: entry.size ?? "1024x1024", ...pricedOf(entry), ...routerKeyOfEntry(entry) /* v0.8.22.61: its router's picture */ }));
    return { options };
}
/**
 * v0.8.18.11 (the AI model is the whole set): the image model a Character draws with: that of its AI model's set
 * (models-file.ts imageModelOf: the entry's imageModel, else the first image model of its provider), or none.
 */
export function characterImageModel(characterId: string): ImageModelEntry | undefined {
    const character = characterConfigs.find((item) => item.id === characterId);
    const entry = character ? imageModelOf(modelsFile, character.model) : undefined;
    return entry ? clone(entry) : undefined;
}

/** Whether an image model can be called for this Character: a local one with its URL; a cloud one not disabled, with this Character's key. */
function imageModelUsable(characterId: string, characterName: string): (entry: ImageModelEntry) => boolean {
    const disabled = new Set(getDisabledProviders() as string[]);
    return (entry) => {
        if (entry.provider === "local") return typeof entry.baseUrl === "string" && entry.baseUrl.trim() !== "";
        if (disabled.has(entry.provider)) return false;
        try { resolveCharacterApiKey(characterId, entry.provider, `Character ${characterName}`, entry.apiKeyEnv); return true; } catch { return false; }
    };
}

/**
 * v0.8.18.12 (image models fall back as speech models do; the order is the default image model, the local image model, then the newest of GPT, Gemini and xAI): the image models a Character draws with, in the order they are tried — its AI model's image
 * model, then that AI model's imageFallback (absent: the default order; models-file.ts imageChainOf) — leaving out the ones it
 * cannot call (no key, a disabled provider, a local one without its URL). Empty: it cannot draw.
 */
export function characterImageChain(characterId: string): ImageModelEntry[] {
    return characterImageChainWith(characterId, characterConfigs.find((item) => item.id === characterId)?.model);
}

/** v0.8.19.108: the image models of an AI model's set that this Character can use (the comparison of AI models: the window's AI model). */
/** v0.8.19.153 (the image models in [Compare AI models]): every image model of models.json this Character can call now. */
export function characterUsableImageModels(characterId: string): ImageModelEntry[] {
    const character = characterConfigs.find((item) => item.id === characterId);
    if (!character) return [];
    return (modelsFile.imageModels ?? []).filter(imageModelUsable(character.id, character.name)).map((entry) => clone(entry));
}

export function characterImageChainWith(characterId: string, modelId: string | undefined): ImageModelEntry[] {
    const character = characterConfigs.find((item) => item.id === characterId);
    if (!character || !modelId) return [];
    return imageChainOf(modelsFile, modelId).filter(imageModelUsable(character.id, character.name)).map((entry) => clone(entry));
}

/**
 * v0.8.18.11 (an AI model saved under a name of the user's is a custom AI model, given to every Character too):
 * the request Akane Chat, Heaven's Door or Gold Experience left (custom-models.ts), applied to models.json at the start —
 * checked whole, all or nothing (an [ERROR] and models.json unchanged when it does not pass) — and removed either way.
 * A custom AI model the card names is not removed (the request's removal is dropped for it, logged).
 * v0.8.19.1 (a static analysis given as a reference; reproduced on 0.8.19.0): "removed either way" is for a
 * request that was read: applied, or refused because it does not pass. When models.json could not be written (the file locked
 * or not writable for a moment), the request stays and is applied the next time (the start, or when a screen asks); until
 * v0.8.19.0 it was removed then too, and the custom AI model never reached this Character.
 */
function applyPendingCustomModels(raw: ModelsFile): ModelsFile {
    const file = path.resolve(PENDING_CUSTOM_MODELS_FILE);
    // v0.8.22.29 (R10): read before anything is applied or removed. A request that cannot be read, or an own card that cannot
    // be read, stops here with the file's name: the request stays and models.json is not changed (below, "removed either
    // way" is for a request that was read). Until then such a request was removed with one line of error, and a card that
    // could not be read was "no AI model of its own": a request that removes the card's AI model was applied.
    const change = waitingRequest(PENDING_CUSTOM_MODELS_FILE, parsePendingCustomModels);
    if (!change) return raw;
    const own = ownCardModels(); // T227: its card's AI model and those of the card's personas
    const chosen = featuresFile.jurisdictionModel; // v0.8.23.21 (T130): in use too (deleted, features.json would not pass the start)
    try {
        const kept = change.remove.filter((id) => own.includes(id) || id === chosen);
        if (kept.length) console.error(`[ERROR] [Model] ${PENDING_CUSTOM_MODELS_FILE}: ${kept.join(", ")} is this Character's AI model or the model chosen to make a refused remark once more; it was not deleted.`);
        // v0.8.22.45: the whole request (with the router's Embedding models, when it has them)
        const next = withCustomModels(raw as unknown as RawModels, { ...change, remove: change.remove.filter((id) => !kept.includes(id)) }) as unknown as ModelsFile;
        try { atomicWrite(MODELS_PATH, next); }
        catch (error) {
            console.error(`[ERROR] [Model] ${PENDING_CUSTOM_MODELS_FILE} passed, but models.json could not be written (${error instanceof Error ? error.message : String(error)}); models.json was not changed and the request is kept for the next time.`);
            return raw;
        }
        rmSync(file, { force: true });
        console.log(`[Model] custom AI models: added ${change.add.map((entry) => String(entry.label)).join(", ") || "none"}, removed ${change.remove.filter((id) => !kept.includes(id)).join(", ") || "none"} (Details).`);
        return next;
    } catch (error) {
        console.error(`[ERROR] [Model] ${PENDING_CUSTOM_MODELS_FILE} could not be applied (${error instanceof Error ? error.message : String(error)}); models.json was not changed.`);
        rmSync(file, { force: true });
        return raw;
    }
}
/**
 * T227: the AI models its card names: its own and those of its personas (persona.ts personaModels). A removal of one of them is
 * not applied: the start checks the card's and each persona's AI model against models.json, and would refuse the card. Read from
 * the loaded settings while it runs, from the card before the cards are loaded.
 */
function ownCardModels(): string[] {
    const loaded = characterConfigs[0];
    return loaded ? [loaded.model, ...personaModels(loaded.personas)] : readOwnCardModel();
}
/**
 * The AI models its card names (its own and its personas'), read before the cards are loaded (the start reads models.json first);
 * none when there is no card yet. v0.8.22.29 (R10): a card that is there and cannot be read is an error that names it (it was "").
 */
function readOwnCardModel(): string[] {
    const file = ownCardIfThere();
    const config = file ? storedCharacterCard(file)?.yaoriConfig : undefined; // v0.8.22.37: the one reader of a card as stored data
    return [...(typeof config?.model === "string" ? [config.model] : []), ...personaModels(config?.personas)];
}
/** T279: its card's pictures as last read, with the file's size and time (read again when the card changes). */
let ownCardPicturesRead: { file: string; size: number; mtimeMs: number; pictures: CardPicture[] } | null = null;
/**
 * T279: the pictures of its own card it can show in a chat (character-card.ts cardPictures); none without a card. The card
 * is read again only when it has changed (its size or time).
 */
export function ownCardPictures(): CardPicture[] {
    const file = ownCardIfThere();
    if (!file) return [];
    const { size, mtimeMs } = statSync(file);
    const last = ownCardPicturesRead;
    if (last && last.file === file && last.size === size && last.mtimeMs === mtimeMs) return last.pictures;
    ownCardPicturesRead = { file, size, mtimeMs, pictures: cardPictures(requiredCharacterCard(file).assets) };
    return ownCardPicturesRead.pictures;
}
/** The file of its own card, or "" when it has no ID or no card yet. */
function ownCardIfThere(): string {
    const characterId = ownCharacterId();
    const card = characterId ? characterCardPath(ownCardFile(characterId)) : "";
    return card && existsSync(card) ? card : "";
}
/**
 * v0.8.22.29 (R10): a request another program left in this Character's folder, read through the one entry with the request's
 * own check as its shape; null only when there is none. One that is there and cannot be read, or is not such a request, is
 * an error that names the file, and it is not removed.
 */
function waitingRequest<T>(name: string, parse: (value: unknown) => T): T | null {
    return storedJson(path.resolve(name), parse);
}
/** While it runs: a request written meanwhile is taken at once when the screens ask (the pull-downs show the new AI model). */
export function adoptPendingCustomModels(): void {
    if (takePendingCustomModels()) configurationChanged();
}
/** The request that waits, taken into its AI models: true when they changed (the one who changed them tells it, once). */
function takePendingCustomModels(): boolean {
    if (!existsSync(path.resolve(PENDING_CUSTOM_MODELS_FILE))) return false;
    const applied = applyPendingCustomModels(modelsFile);
    if (applied === modelsFile) return false; // the request was not applied (refused, or models.json could not be written): nothing changed
    modelsFile = validateModels(applied);
    return true;
}

/** One Embedding model as typed on the screen, checked as an entry of the list (used by [Check connection]; nothing is written). */
export function embeddingSettingOf(input: Record<string, unknown>): LongMemoryEmbeddingConfig {
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new ModelDetailsError(400, "The setting must be an object.");
    const known = typeof input.id === "string" ? modelsFile.embeddingModels.find((entry) => entry.id === input.id) : undefined;
    const raw = { id: "checked", label: "checked", ...(known ?? {}), ...input } as Record<string, unknown>;
    let file: ModelsFile;
    try { file = validateModels({ ...clone(modelsFile), embeddingModels: [raw as unknown as EmbeddingModelEntry], models: modelsFile.models.map(({ embedding: _e, ...rest }) => rest) }); }
    catch (error) { throw new ModelDetailsError(400, error instanceof Error ? error.message : String(error)); }
    const entry = file.embeddingModels[0]!;
    if (entry.provider === "openai-compatible" && !entry.baseUrl) throw new ModelDetailsError(400, "A local LLM needs its server's URL.");
    if (entry.provider === "sparse" && !entry.baseUrl) throw new ModelDetailsError(400, "A sparse model needs its server's URL."); // v0.8.15.143
    return embeddingConfigOf(entry);
}
function pendingEmbedding(): PendingEmbedding | null {
    // v0.8.15.137: one reader (embedding-choice.ts; Heaven's Door reads it too). v0.8.22.30 (R10): the one read of a request.
    return waitingRequest(PENDING_EMBEDDING_FILE, parsePendingEmbedding);
}
/** At the start: the request written into models.json, checked whole; a request that was read is removed either way (v0.8.22.30: one that cannot be read is an error, and stays). */
function applyPendingEmbedding(raw: ModelsFile): ModelsFile {
    const file = path.resolve(PENDING_EMBEDDING_FILE);
    const pending = pendingEmbedding(); // v0.8.22.30 (R10): before the try: one that cannot be read is an error, and it stays
    if (!pending) return raw;
    try {
        const next = withPendingEmbedding(raw, pending);
        // v0.8.19.1: a request that passed stays when models.json could not be written, and is applied the next time (as
        // applyPendingCustomModels; until v0.8.19.0 it was removed then too and the setting was lost).
        try { atomicWrite(MODELS_PATH, next); }
        catch (error) {
            console.error(`[ERROR] [Embedding] ${PENDING_EMBEDDING_FILE} passed, but models.json could not be written (${error instanceof Error ? error.message : String(error)}); models.json was not changed and the request is kept for the next time.`);
            return raw;
        }
        rmSync(file, { force: true });
        console.log(`[Embedding] the Embedding models were set in models.json (${Object.keys(pending.models).join(", ") || "local LLMs"}) (Details); memories are given vectors of them in turn`);
        return next;
    } catch (error) {
        console.error(`[ERROR] [Embedding] ${PENDING_EMBEDDING_FILE} could not be applied (${error instanceof Error ? error.message : String(error)}); models.json was not changed.`);
        rmSync(file, { force: true });
        return raw;
    }
}
/** v0.8.15.139: what [Detailed settings] of an AI model shows (embedding-choice.ts), and the request saved for the next start. */
export type OwnEmbedding = { current: EmbeddingView; pending: EmbeddingView | null };
/** The request waiting for the next start (null: none); one that cannot be read is the error the screen is told. */
function readablePendingEmbedding(): PendingEmbedding | null {
    try { return pendingEmbedding(); } catch (error) { throw new ModelDetailsError(500, error instanceof Error ? error.message : String(error)); }
}
export function ownEmbedding(modelId: string): OwnEmbedding {
    const pending = readablePendingEmbedding();
    return { current: embeddingView(modelsFile, modelId, embeddingEntryUsable), pending: pending ? pendingView(modelsFile, pending, modelId, embeddingEntryUsable) : null };
}
export function saveOwnEmbedding(input: Record<string, unknown>): OwnEmbedding {
    // v0.8.22.9: a request that is there and cannot be read is an error, as for the screen (it was replaced by this one, without a word).
    // One that reads but cannot be applied any more (a model it names is gone since) is replaced by this one.
    let previous = readablePendingEmbedding(), base = modelsFile;
    if (previous) { try { base = validateModels(withPendingEmbedding(modelsFile, previous)); } catch { previous = null; } }
    const change = embeddingChangeOf(base, input);
    atomicWrite(path.resolve(PENDING_EMBEDDING_FILE), JSON.parse(pendingEmbeddingText(mergedPendingEmbedding(previous, change))));
    console.log(`[Embedding] the Embedding models were saved (${changeLabel(change)}); they are applied on the next start (Details).`);
    return ownEmbedding(change.model);
}

function validateFeatures(input: FeatureConfig, models: ModelsFile): FeatureConfig {
    assertKnownFields(input, FEATURES_FIELDS, "config/features.json");
    assertVersionOne(input.version, "config/features.json");
    if (typeof input.reproductiveLifecycle !== "boolean") {
        throw new Error("config/features.json: reproductiveLifecycle must be a boolean.");
    }
    if (input.humanFork !== undefined && typeof input.humanFork !== "boolean") throw new Error("config/features.json: humanFork must be a boolean.");
    if (typeof input.jurisdictionSwitch !== "boolean") throw new Error("config/features.json: jurisdictionSwitch must be a boolean.");
    const chosen = input.jurisdictionModel;
    if (chosen !== null && !(typeof chosen === "string" && models.models.some((model) => model.id === chosen))) {
        throw new Error("config/features.json: jurisdictionModel must be null or the ID of a model of config/models.json."); // v0.8.23.21 (T130)
    }
    return { version: 1, reproductiveLifecycle: input.reproductiveLifecycle, ...(input.humanFork !== undefined ? { humanFork: input.humanFork } : {}),
        jurisdictionSwitch: input.jurisdictionSwitch, jurisdictionModel: chosen };
}

function validateAll(): void {
    modelsFile = validateModels(modelsFile);
    settingsFile = validateSettings(settingsFile);
    // v0.8.15.19: USERs come only from Akane Chat (independent-character-phase2.ts); the Character keeps no USER cards.
    characterConfigs = loadOwnCharacter();
    featuresFile = validateFeatures(featuresFile, modelsFile);
}

/**
 * v0.8.15.19 (B6, no silent reset): the group participation record is version 1 with a groups object; anything else
 * is a startup error (before, it was silently emptied and the Character lost its group history).
 */
function validatedMembershipFile(raw: unknown): MembershipFile {
    const value = raw as Partial<MembershipFile> | null;
    if (!value || value.version !== 1 || !value.groups || typeof value.groups !== "object" || Array.isArray(value.groups)) {
        throw new Error(`${MEMBERSHIP_PATH} is not a version 1 group participation record (version, groups).`);
    }
    return value as MembershipFile;
}

export function loadConfiguration(): void {
    if (!existsSync(MODELS_PATH)) {
        throw new Error(`[Config] required models.json is missing: ${MODELS_PATH}`);
    }
    if (!existsSync(SETTINGS_PATH)) {
        throw new Error(`[Config] required settings.json is missing: ${SETTINGS_PATH}`);
    }
    if (!existsSync(FEATURES_PATH)) {
        throw new Error(`[Config] required features.json is missing: ${FEATURES_PATH}`);
    }
    settingsFile = readJson<SettingsFile>(SETTINGS_PATH);
    modelsFile = readJson<ModelsFile>(MODELS_PATH);
    featuresFile = readJson<FeatureConfig>(FEATURES_PATH);
    // v0.8.15.19 (B27): no group participation yet is an empty record; it is written when the Character first joins a
    // group (recordGroupParticipation), not created at load. A file of another shape is a startup error (B6).
    membershipFile = existsSync(MEMBERSHIP_PATH) ? validatedMembershipFile(readJson<unknown>(MEMBERSHIP_PATH)) : { version: 1, groups: {} };
    // v0.8.18.11: the lists first (the local image servers, the Embedding models), then the custom AI models that may name
    // them, then the settings of the entries (which may be a custom one's and name an image model).
    modelsFile = applyPendingImageModels(modelsFile); // v0.8.15.174
    modelsFile = applyPendingEmbedding(modelsFile); // v0.8.15.125
    modelsFile = applyPendingCustomModels(modelsFile); // v0.8.18.11
    modelsFile = applyPendingModelEntry(modelsFile);
    modelsFile = validateModels(modelsFile);
    validateAll();
    applyPendingModel();
    applyPendingDefaultModel(); // v0.8.22.51
    followDefaultModel(); // T339: after both requests, so the default taken at this start is followed
    setDetailedDiagnosticsEnabled(settingsFile.detailedLogs);
}

export type ConfigurationSnapshot = {
    settings: SettingsFile; characters: CharacterConfig[];
    models: ModelsFile; features: FeatureConfig; membership: MembershipFile;
    /** T330: the time zone for all chats in use when the snapshot was taken (a worker is told no zone by Akane Chat itself). */
    timeZone: string;
};

/** Structured-cloneable configuration; no API key values are stored in this snapshot. */
export function configurationSnapshot(): ConfigurationSnapshot {
    return clone({ settings: settingsFile, characters: characterConfigs,
        models: modelsFile, features: featuresFile, membership: membershipFile, timeZone: getConfiguredTimeZone() });
}

export function applyConfigurationSnapshot(snapshot: ConfigurationSnapshot): void {
    if (isMainThread) throw new Error("Configuration snapshots are worker-only.");
    const value = clone(snapshot);
    settingsFile = value.settings; characterConfigs = value.characters;
    modelsFile = value.models; featuresFile = value.features;
    membershipFile = value.membership;
    setDetailedDiagnosticsEnabled(settingsFile.detailedLogs);
    setConfiguredTimeZone(value.timeZone);
}

if (!isMainThread && workerData?.yaoriSemanticWorker === true) {
    applyConfigurationSnapshot(workerData.configuration);
} else {
    loadConfiguration();
}

export function getCharacterConfigs(): CharacterConfig[] {
    return clone(characterConfigs);
}

type LineageEdge = {
    childId: string;
    parentId: string;
    forkedAt: string;
    sharedExperience: boolean;
};

function lineageEdges(): LineageEdge[] {
    return characterConfigs.flatMap((character) => {
        const lineage = character.lineage;
        if (!lineage) return [];
        return [{
            childId: character.id,
            parentId: lineage.forkedFrom,
            forkedAt: lineage.forkedAt,
            sharedExperience: lineage.sharedExperience !== false,
        }];
    });
}

function lineageAdjacency(): Map<string, Array<{ otherId: string; edge: LineageEdge }>> {
    const map = new Map<string, Array<{ otherId: string; edge: LineageEdge }>>();
    for (const edge of lineageEdges()) {
        const child = map.get(edge.childId) ?? [];
        child.push({ otherId: edge.parentId, edge });
        map.set(edge.childId, child);
        const parent = map.get(edge.parentId) ?? [];
        parent.push({ otherId: edge.childId, edge });
        map.set(edge.parentId, parent);
    }
    return map;
}

/** Common pre-fork identity cutoff. For a lineage path, the earliest fork on that path is the shared-history boundary. */
export function sharedPreForkCutoff(characterA: string, characterB: string): string | null {
    if (characterA === characterB) return null;
    const adjacency = lineageAdjacency();
    const queue: Array<{ id: string; cutoffMs: number }> = [{ id: characterA, cutoffMs: Number.POSITIVE_INFINITY }];
    const visited = new Set<string>([characterA]);
    while (queue.length > 0) {
        const current = queue.shift()!;
        for (const { otherId, edge } of adjacency.get(current.id) ?? []) {
            if (visited.has(otherId)) continue;
            const edgeTime = new Date(edge.forkedAt).getTime();
            const cutoffMs = Math.min(current.cutoffMs, edgeTime);
            if (otherId === characterB) return new Date(cutoffMs).toISOString();
            visited.add(otherId);
            queue.push({ id: otherId, cutoffMs });
        }
    }
    return null;
}

export function charactersSharePreForkIdentityAt(characterA: string, characterB: string, timestamp: string): boolean {
    const cutoff = sharedPreForkCutoff(characterA, characterB);
    if (!cutoff) return false;
    const time = new Date(timestamp).getTime();
    return Number.isFinite(time) && time <= new Date(cutoff).getTime();
}

export function lineageCharacterIds(characterId: string): string[] {
    const adjacency = lineageAdjacency();
    const visited = new Set<string>([characterId]);
    const queue = [characterId];
    while (queue.length > 0) {
        const current = queue.shift()!;
        for (const { otherId } of adjacency.get(current) ?? []) {
            if (visited.has(otherId)) continue;
            visited.add(otherId);
            queue.push(otherId);
        }
    }
    return [...visited];
}

export function characterLineageRelations(characterId: string): Array<{
    peerId: string;
    forkedAt: string;
    sharedExperience: boolean;
    /** v0.8.13.6: true when characterId is the branch made by the fork (peerId is its source). */
    forked: boolean;
}> {
    return (lineageAdjacency().get(characterId) ?? []).map(({ otherId, edge }) => ({
        peerId: otherId,
        forkedAt: edge.forkedAt,
        sharedExperience: edge.sharedExperience,
        forked: edge.childId === characterId,
    }));
}

/**
 * A lineage peer's name. v0.8.15.21: a Character's folder holds only its own card (v0.8.15.19, B28), so its only lineage
 * peer is the fork source its card names, and the name is that card's lineage.forkedFromName (required). Any other id is
 * not a lineage peer: an error, never a guessed name. (v0.8.15.26: the lineage functions above walk the edges of the
 * loaded cards; only the own card is loaded, so there is at most the one edge to its fork source.)
 */
export function lineagePeerName(peerId: string): string {
    const name = characterConfigs.find((character) => character.lineage?.forkedFrom === peerId)?.lineage?.forkedFromName;
    if (!name) throw new Error(`Character ${peerId} is not the fork source named by a loaded card.`);
    return name;
}

export function getFeatureConfig(): FeatureConfig {
    return clone(featuresFile);
}

export function getModelConfigs(): ModelConfig[] {
    return clone(modelsFile.models);
}

/** v0.8.15.171: one image-generation model of models.json (v0.8.16.4: the getter of the whole list, used by nothing, is gone). */
export function getImageModelConfig(id: string): ImageModelEntry | undefined {
    const entry = (modelsFile.imageModels ?? []).find((item) => item.id === id);
    return entry ? clone(entry) : undefined;
}

export function getSelectableModelConfigs(): ModelConfig[] {
    return clone(modelsFile.models.filter((model) => model.selectable !== false));
}

export function getModelConfig(modelId: string): ModelConfig | undefined {
    const model = modelsFile.models.find((item) => item.id === modelId);
    return model ? clone(model) : undefined;
}

export function getDisabledProviders(): ApiKeyProvider[] {
    return [...(modelsFile.disabledProviders ?? [])];
}

export function isProviderDisabled(provider: ApiKeyProvider): boolean {
    return (modelsFile.disabledProviders ?? []).includes(provider);
}

/**
 * v0.8.15.139 (DEVELOPMENT-HANDOVER "Embedding model"): the Embedding models this Character uses are
 * those of its own AI model (models.json: the model's `embedding`, else the default; embedding-summary.ts), also while a
 * fallback model answers. Long-term Memory and Research results use the same ones; the first is the main one. While the
 * default cannot be known yet (no key, no local LLM), the one model is "auto": it is looked for again each time it is
 * needed, so a key saved later is used at once (embedding-client.ts AutoEmbeddingClient).
 */
function embeddingsInUse(): LongMemoryEmbeddingConfig[] {
    const model = characterConfigs[0]?.model;
    if (!model) return [];
    const { configs, defaulted } = embeddingConfigsOf(modelsFile, model, embeddingEntryUsable);
    // v0.8.15.143: the sparse models are searched beside these (getSparseEmbeddingConfigs), not as vectors.
    const dense = configs.filter((config) => config.provider !== "sparse");
    return dense.length === 0 && defaulted ? [{ enabled: true, provider: "auto", model: "auto" }] : dense;
}
/**
 * v0.8.15.143 (the keyword key is BGE-M3 sparse; DEVELOPMENT-HANDOVER "Recall keys and summaries"): the
 * sparse models the Character's AI model uses (checked in its Embedding models; never a default). Long-term Memory and
 * Research results give each memory and claim the weights of each, and search them beside the Embedding models' vectors.
 */
export function getSparseEmbeddingConfigs(): LongMemoryEmbeddingConfig[] {
    const model = characterConfigs[0]?.model;
    if (!model) return [];
    return embeddingConfigsOf(modelsFile, model, embeddingEntryUsable).configs.filter((config) => config.provider === "sparse");
}
const NO_EMBEDDING: LongMemoryEmbeddingConfig = { enabled: false, provider: "auto", model: "auto" };

/** v0.8.15.18: the Embedding models as the character editors show them (embedding-summary.ts). */
export function embeddingModelSummary(): EmbeddingSummary[] {
    const model = characterConfigs[0]?.model;
    return model ? embeddingSummaryFor(modelsFile, model, embeddingEntryUsable) : [];
}

export function getLongMemoryEmbeddingConfig(): LongMemoryEmbeddingConfig & { section?: "longMemory" } {
    const [first] = embeddingsInUse();
    return first ? { ...first, ...(first.provider === "auto" ? { section: "longMemory" as const } : {}) } : clone(NO_EMBEDDING);
}
/** v0.8.15.127: the Embedding models long-term memory uses beside getLongMemoryEmbeddingConfig() (each its own vector). */
export function getLongMemoryAdditionalEmbeddingConfigs(): LongMemoryEmbeddingConfig[] {
    return embeddingsInUse().slice(1);
}
/** v0.8.15.131: the same for Research results (v0.8.15.139: the same models). */
export function getSemanticKnowledgeAdditionalEmbeddingConfigs(): SemanticKnowledgeEmbeddingConfig[] {
    return embeddingsInUse().slice(1);
}

export function getSemanticKnowledgeEmbeddingConfig(): SemanticKnowledgeEmbeddingConfig & { section?: "semanticKnowledge" } {
    const [first] = embeddingsInUse();
    return first ? { ...first, ...(first.provider === "auto" ? { section: "semanticKnowledge" as const } : {}) } : clone(NO_EMBEDDING);
}

export function getServicePortsConfig(): ServicePortsConfig {
    return clone(settingsFile.ports);
}

export function getLlmActivityConnectionConfig(): LlmActivityConnectionConfig {
    return clone(settingsFile.llmActivity);
}

export function getIndependentCharacterInterfaceConfig(): IndependentCharacterInterfaceConfig {
    return clone(settingsFile.independentCharacterInterface);
}

/**
 * v0.8.15.19 (B7): this Character's own ID (the variable independentCharacterInterface.characterIdEnv of its .env), the
 * prefix of its own API key names. The server does not start without it (independent-character-handshake.ts); a tool or
 * test that loads the modules without it gets null (keys without the prefix only, as characterApiKeyCandidates says).
 * v0.8.15.26: it also names the only card the Character reads, data/characters/<this ID>.png (loadOwnCharacter).
 */
export function ownCharacterId(): string | null {
    const id = process.env[settingsFile.independentCharacterInterface.characterIdEnv]?.trim();
    return id ? id : null;
}

/**
 * v0.8.15.19 (B7): an Embedding model of OpenAI or Google Gemini is usable when its key is found in the four steps and its
 * provider is on; v0.8.15.139: a local one when it is registered (its server's URL is written). v0.8.22.45: a router's is
 * usable as a company's is, with the key its entry names (the router's key).
 */
function embeddingEntryUsable(entry: EmbeddingModelEntry): boolean {
    if (serverEmbedding(entry)) return serverEmbeddingRegistered(entry); // v0.8.15.143: a local LLM or a sparse server
    const provider = entry.provider as "openai" | "google";
    return Boolean(embeddingApiKey(ownCharacterId(), provider, entry.apiKeyEnv)) && !isProviderDisabled(provider);
}


/**
 * v0.8.10.6: the current USER is the one selected in Akane Chat, as it tells this Character. v0.8.15.19: USERs come only
 * from Akane Chat (no USER cards in the Character's folder). Until Akane Chat has told them, no USER is known: like a
 * chat Akane Chat has not given yet, nothing is guessed (no USER, no USER list; a {{user}} macro stays as written).
 */
let externalActiveUser: (() => { id: string; name: string; birthDate?: string; sex?: string; profile?: string; multipleUsers?: boolean; users?: { name: string; birthDate?: string; sex?: string }[] } | null) | null = null;
export function setExternalActiveUserSource(source: typeof externalActiveUser): void { externalActiveUser = source; }
function externalUser(): UserProfile | null {
    const user = externalActiveUser?.();
    if (!user?.id || !user.name) return null;
    const sex = user.sex === "male" || user.sex === "female" || user.sex === "diverse" ? user.sex : undefined;
    return { id: user.id, name: user.name, ...(user.birthDate ? { birthDate: user.birthDate } : {}), ...(sex ? { sex } : {}), ...(user.profile ? { profile: user.profile } : {}) };
}

/**
 * The name of this Character's producer: the other person of its individual chat, as Akane Chat tells it (the
 * deprecated {{user}} macro expands to it in every chat). Null when not known (no Akane Chat connection yet).
 */
let externalProducerUserName: (() => string | null) | null = null;
export function setExternalProducerUserNameSource(source: typeof externalProducerUserName): void { externalProducerUserName = source; }
export function getProducerUserName(): string | null { const name = externalProducerUserName?.()?.trim(); return name ? name : null; }

/** Whether more than one USER can talk to the Character, as Akane Chat tells it (not told yet: no, nothing is assumed). */
export function hasMultipleUsers(): boolean {
    return externalActiveUser?.()?.multipleUsers === true;
}

/** v0.8.10.8: every USER's name, birth date and sex, as Akane Chat tells them (not told yet: none). */
export function knownUserIdentities(): { name: string; birthDate?: string; sex?: string }[] {
    const external = externalActiveUser?.();
    return external?.id && Array.isArray(external.users) ? external.users.map((item) => ({ ...item })) : [];
}

/** The USER selected in Akane Chat; null until Akane Chat has told it. */
export function getActiveUserProfile(): UserProfile | null {
    return externalUser();
}

export function getUserProfile(userId: string): UserProfile | undefined {
    const external = externalUser();
    return external?.id === userId ? external : undefined;
}

/** Persist first; failed saves must leave every in-memory settings view unchanged. */
export function getDetailedLogsEnabled(): boolean {
    return settingsFile.detailedLogs;
}

/** T330: the time zone in use where this is asked (time-zone.ts: the chat's inside a chat's work, else the one for all chats). */
export function getUiTimeZone(): string {
    return getConfiguredTimeZone();
}

export function getCharacterCardPathForAdmin(characterId: string): { filePath: string; cardFile: string } {
    const config = characterConfigs.find((item) => item.id === characterId);
    if (!config) throw new Error(`Character ${characterId} does not exist.`);
    return { filePath: characterCardPath(config.cardFile), cardFile: config.cardFile };
}

export function replaceCharacterCardImage(characterId: string, image: Buffer): { cardFile: string } {
    const { filePath, cardFile } = getCharacterCardPathForAdmin(characterId);
    // v0.8.19.73: a picture larger than a Character's picture may be is made smaller as it comes in
    replaceCharacterImageInPng(filePath, fittedPicture(image), image); // T279: the card chosen gives its assets (a smaller picture has lost its chunks)
    reloadOwnCharacter();
    return { cardFile };
}

/** v0.8.15.26: after writing its own card, the Character reads it again (the only card it reads) and returns it. */
function reloadOwnCharacter(): CharacterConfig {
    characterConfigs = loadOwnCharacter();
    const character = characterConfigs[0];
    if (!character) throw new Error("This Character's own card is not loaded.");
    return clone(character);
}

/**
 * Saves the settings of this Character's own card (Akane Chat's character management). v0.8.15.26: only its own, loaded
 * card is changed; no card is created here (a new Character's card is made by character-provisioning.ts; a Character
 * folder holds only its own card). The name upsertCharacter and the optional originalId are kept from when one process
 * held several Characters; without the own Character's ID it is an error.
 */
/** v0.8.19.76 (upsertCharacter to a cyclomatic complexity of 20 or less too): the switches an editor leaves out keep their saved values. */
function keptSwitches(input: CharacterConfig, existing: CharacterConfig): Partial<CharacterConfig> {
    return {
        cognition: cognitionFamily(input.sex ?? existing.sex) !== cognitionFamily(existing.sex)
            ? input.cognition : (input.cognition === undefined ? existing.cognition : input.cognition),
        webSearch: input.webSearch ?? existing.webSearch,
        cardSystemPrompt: input.cardSystemPrompt ?? existing.cardSystemPrompt,
        cardPostHistoryInstructions: input.cardPostHistoryInstructions ?? existing.cardPostHistoryInstructions,
        activeContextHover: input.activeContextHover ?? existing.activeContextHover,
        cardGreetingChoice: input.cardGreetingChoice ?? existing.cardGreetingChoice, // T280
        modelFollowsDefault: input.modelFollowsDefault ?? existing.modelFollowsDefault, // T339
        typingSecondsPerCharacter: input.typingSecondsPerCharacter ?? existing.typingSecondsPerCharacter,
        ...keptValues(input, existing),
    };
}

/** v0.8.19.227: the card's values an editor leaves out stay; an empty list clears them. */
function keptValues(input: CharacterConfig, existing: CharacterConfig): { values?: string[] } {
    return { values: input.values ?? existing.values };
}

/** v0.8.19.76: the body fields of an edit: the type, the pre-cyberization sex, the lineage and the reproductive settings as kept or changed. */
function keptBody(input: CharacterConfig, existing: CharacterConfig): Partial<CharacterConfig> {
    const sameType = input.sex === undefined || input.sex === existing.sex;
    return {
        ...(input.sex === undefined ? { sex: existing.sex } : {}),
        ...((input as CharacterConfig & { preCyberizationSex?: string }).preCyberizationSex === undefined && sameType
            ? { preCyberizationSex: existing.preCyberizationSex } : {}),
        ...(input.lineage === undefined ? { lineage: existing.lineage } : {}),
    };
}

/** v0.8.19.76: the reproductive settings of an edit (kept, or changed by the editor's forward transition). */
function keptReproductive(input: CharacterConfig, existing: CharacterConfig): Partial<CharacterConfig> {
    if (input.reproductive === undefined && (input.sex === undefined || input.sex === existing.sex)) return { reproductive: existing.reproductive };
    // v0.8.13.5: an editor's forward change of the stage is menarche / spermarche now; a side past it never
    // goes back; the records come from the card or from this transition only (puberty-rules.ts).
    return input.reproductive ? { reproductive: withManualPubertyTransition(existing, input) } : {};
}

/** v0.8.19.76: what an edit becomes before it is checked: the edit over the saved card (the fields an editor never sets stay as saved). */
function mergedCharacterEdit(input: CharacterConfig, existing: CharacterConfig): CharacterConfig {
    return {
        ...input,
        ...keptSwitches(input, existing),
        ...keptBody(input, existing),
        // v0.8.10.17: permanent; an editor cannot set or clear it (only Heaven's Door's type change sets it).
        sexChanged: existing.sexChanged,
        // v0.8.13.2: recorded by the cyberization itself; an editor cannot set, change or clear it.
        cyberization: existing.cyberization,
        // v0.8.15.169: recorded by Heaven's Door's Prosthetic -> Synthetic change; an editor cannot set, change or clear it.
        syntheticSince: existing.syntheticSince,
        // v0.8.13.59: whose it is (its producer) is set when the Character comes to be; an editor keeps it.
        producer: existing.producer,
        // T132: the personas are the card's; an editor keeps them.
        personas: existing.personas,
        ...keptReproductive(input, existing),
    };
}

export function upsertCharacter(input: CharacterConfig, originalId?: string): CharacterConfig {
    const existing = originalId ? characterConfigs.find((item) => item.id === originalId) : undefined;
    if (!existing) throw new Error(`Character ${originalId ?? input.id} is not this Character's loaded card; only its own card is changed.`);
    if (input.sex !== undefined && input.sex !== existing.sex) {
        throw new Error("An existing Character's type cannot be changed here. Heaven's Door changes a Human type (among male / female / diverse, or cyberization to prosthetic).");
    }
    const character = validateCharacter(mergedCharacterEdit(input, existing));
    if (originalId !== character.id) throw new Error("An existing Character ID cannot be changed.");
    if (existing.cardFile !== character.cardFile) {
        throw new Error("An existing Character's PNG file name cannot be changed. Replace the card under the same file name.");
    }
    const filePath = characterCardPath(character.cardFile);
    if (!existsSync(filePath)) throw new Error(`PNG card ${character.cardFile} is missing from data/characters/.`);
    updateCharacterYaoriConfigInPng(filePath, toCardConfig(character), character.name);
    return reloadOwnCharacter();
}

/**
 * v0.8.13.2: the Character's own cyberization (its wish, approved by the person in its 1:1 chat): its own card becomes a
 * Prosthetic body by the same rules as Heaven's Door (cyberization-rules.ts). Memory settings, the typing speed and
 * everything else are kept. Returns the updated configuration; the caller reloads the runtime.
 */
/**
 * v0.8.13.59: the name the Character heard its producer called (its individual chat's participants). Only the name of
 * its own producer changes, in its own card; whose Character it is never changes this way. Returns whether it changed.
 */
export function rememberCharacterProducerName(characterId: string, producerId: string, name: string): boolean {
    const existing = characterConfigs.find((item) => item.id === characterId);
    if (!existing?.producer || existing.producer.id !== producerId) return false;
    const producer = normalizeCharacterProducer({ id: producerId, name });
    if (!producer?.name || producer.name === existing.producer.name) return false;
    const character = validateCharacter({ ...existing, producer } as CharacterConfig);
    updateCharacterYaoriConfigInPng(characterCardPath(character.cardFile), toCardConfig(character), character.name);
    reloadOwnCharacter();
    return true;
}

/** T49: whether the Character makes and drops voices of its own inner meeting itself (its card's cognition.makeOwnVoices; absent: no). */
export function makesOwnVoices(cognition: { makeOwnVoices?: boolean } | undefined): boolean { return cognition?.makeOwnVoices === true; }
/** T244 (A26-01): the card's own voices are not changed: it no longer makes its own voices (switched off while it was answering). */
export class OwnVoicesSwitchedOff extends Error {
    constructor() { super("it no longer makes voices of its own (switched off while it was answering)"); this.name = "OwnVoicesSwitchedOff"; }
}
/**
 * v0.9.2 (T49, R01: the Character makes the voices of its own inner meeting): the voices it made itself (deliberation.ts newVoiceEntry,
 * "custom" ones with by: "character") are added to the end of its own card's cognition.consultModels, kept with the others (the
 * same place and shape as the voices set in Heaven's Door: R07). For each, whether it was added: false when the same voice (model,
 * way of thinking) is already there. T209 (A92-05, R16): the card is written once for all of them (none changed: not written).
 * v0.9.8 (T49: whether to keep a voice it made, the Character decides): `drop`, the voices it made that it takes away ({ model, way }):
 * only an entry it made itself (by: "character") with that AI model and way of thinking goes; for each, whether it went (false: no
 * such entry now, such as one changed in Heaven's Door). Added and taken away in the same one write. Everything else on the card is kept.
 */
export function changeOwnConsultVoices(characterId: string, add: readonly ConsultEntry[], drop: ReadonlyArray<{ model: string; way: string }>): { added: boolean[]; dropped: boolean[] } {
    const existing = characterConfigs.find((item) => item.id === characterId);
    if (!existing) throw new Error(`Character ${characterId} does not exist.`);
    // T244 (A26-01): read where the card is written, from its settings now; a reply begun before the switch was saved off changes nothing.
    if (!makesOwnVoices(existing.cognition)) throw new OwnVoicesSwitchedOff();
    let character = existing;
    const withVoices = (voices: ConsultEntry[]): CharacterConfig => validateCharacter({ ...character, cognition: { ...character.cognition, consultModels: voices } });
    const voicesNow = (): ConsultEntry[] => character.cognition?.consultModels ?? []; // absent: it consults nobody (yet, or none left)
    const added = add.map((entry) => {
        const voices = voicesNow();
        const next = withVoices([...voices, entry]);
        if (next.cognition?.consultModels?.length === voices.length) return false;
        character = next;
        return true;
    });
    const dropped = drop.map((voice) => {
        const voices = voicesNow();
        const at = voices.findIndex((entry) => { const made = ownVoiceOf(entry); return made?.model === voice.model && made.way === voice.way; });
        if (at < 0) return false;
        character = withVoices(voices.filter((_entry, index) => index !== at)); // none left: stored as absent (cognition.ts)
        return true;
    });
    if (!added.includes(true) && !dropped.includes(true)) return { added, dropped };
    updateCharacterYaoriConfigInPng(characterCardPath(character.cardFile), toCardConfig(character), character.name);
    reloadOwnCharacter();
    return { added, dropped };
}
/**
 * v0.9.8 (T49, R13: the one rule of a voice the Character made itself, for the card's writer here and deliberation.ts): a card's entry
 * as the voice it made ({ model, way }: a "custom" one with by: "character" and its way of thinking), else null (a voice set in
 * Heaven's Door, or one changed there and no longer marked).
 */
export function ownVoiceOf(entry: unknown): { model: string; way: string } | null {
    const voice = entry && typeof entry === "object" ? entry as { model?: unknown; prompt?: unknown; by?: unknown } : {};
    return voice.by === "character" && typeof voice.model === "string" && typeof voice.prompt === "string" && voice.prompt ? { model: voice.model, way: voice.prompt } : null;
}

export function cyberizeCharacter(characterId: string, reason: CyberizationReason, at = new Date()): CharacterConfig {
    const existing = characterConfigs.find((item) => item.id === characterId);
    if (!existing) throw new Error(`Character ${characterId} does not exist.`);
    const identity = cyberizedIdentity(existing, at, reason);
    const { reproductive: _dropped, ...rest } = existing;
    const character = validateCharacter({ ...rest, ...identity, sexChanged: existing.sexChanged } as CharacterConfig);
    updateCharacterYaoriConfigInPng(characterCardPath(character.cardFile), toCardConfig(character), character.name);
    return reloadOwnCharacter();
}

function withManualPubertyTransition(existing: CharacterConfig, input: CharacterConfig): NonNullable<CharacterConfig["reproductive"]> {
    const after = input.reproductive!;
    const sex = input.sex ?? existing.sex;
    if (sex !== existing.sex || !["female", "male", "diverse"].includes(sex ?? "") || existing.sexChanged) return { ...after, menarcheAt: undefined, spermarcheAt: undefined };
    const { startedCycle, ...records } = manualPubertyTransition(sex, existing.reproductive, after, new Date(), getUiTimeZone());
    return { ...after, menarcheAt: records.menarcheAt, spermarcheAt: records.spermarcheAt, ...(startedCycle ? { menstrualCycle: startedCycle } : {}) };
}

type PubertyReproductive = NonNullable<CharacterConfig["reproductive"]>;

/** The reproductive settings after a puberty event, or null when the event does not apply to this Character any more. */
function reproductiveAfterPubertyEvent(existing: CharacterConfig, kind: PubertyKind, at: Date, localDate: string): PubertyReproductive | null {
    if (existing.sexChanged || !existing.birthDate || !["female", "male", "diverse"].includes(existing.sex ?? "")) return null;
    const reproductive: PubertyReproductive = structuredClone(existing.reproductive ?? {});
    const applied = kind === "menarche"
        ? appliedMenarche(reproductive, femaleStageKey(existing.sex), at, localDate)
        : appliedSpermarche(reproductive, maleStageKey(existing.sex), at);
    return applied ? reproductive : null;
}

/** The stage field of the card's female side (none for a male). */
function femaleStageKey(sex: CharacterConfig["sex"]): "stage" | "femaleStage" | null {
    return sex === "female" ? "stage" : sex === "diverse" ? "femaleStage" : null;
}

/** The stage field of the card's male side (none for a female). */
function maleStageKey(sex: CharacterConfig["sex"]): "stage" | "maleStage" | null {
    return sex === "male" ? "stage" : sex === "diverse" ? "maleStage" : null;
}

/** Menarche on the female side: it becomes reproductive and its first cycle starts. Returns whether it applied. */
function appliedMenarche(reproductive: PubertyReproductive, female: "stage" | "femaleStage" | null, at: Date, localDate: string): boolean {
    if (!female || reproductive[female] !== "pre_menarche" || reproductive.adultPreMenarcheConfirmed === true) return false;
    (reproductive as Record<string, unknown>)[female] = "reproductive";
    delete reproductive.adultPreMenarcheConfirmed;
    reproductive.menstrualCycle ??= { enabled: true, baselineDay1: localDate, cycleDays: FIRST_CYCLE_DAYS };
    reproductive.menarcheAt = at.toISOString();
    return true;
}

/** Spermarche on the male side: it becomes post_spermarche. Returns whether it applied. */
function appliedSpermarche(reproductive: PubertyReproductive, male: "stage" | "maleStage" | null, at: Date): boolean {
    if (!male || reproductive[male] !== "pre_spermarche") return false;
    (reproductive as Record<string, unknown>)[male] = "post_spermarche";
    reproductive.spermarcheAt = at.toISOString();
    return true;
}

/**
 * v0.8.13.5: menarche / spermarche happened (puberty.ts decides when): the Character updates its own card, through the
 * same path as its own cyberization. Menarche: the female side becomes reproductive and, when no cycle is configured, a
 * 28-day cycle starts with day 1 = the event's local date; spermarche: the male side becomes post_spermarche. The event
 * time is recorded (menarcheAt / spermarcheAt). Returns null (nothing changed) when the event does not apply any more.
 */
export function applyPubertyEvent(characterId: string, kind: PubertyKind, at: Date, localDate: string): CharacterConfig | null {
    const existing = characterConfigs.find((item) => item.id === characterId);
    if (!existing) throw new Error(`Character ${characterId} does not exist.`);
    const reproductive = reproductiveAfterPubertyEvent(existing, kind, at, localDate);
    if (!reproductive) return null;
    const character = validateCharacter({ ...existing, reproductive });
    updateCharacterYaoriConfigInPng(characterCardPath(character.cardFile), toCardConfig(character), character.name);
    return reloadOwnCharacter();
}

/**
 * v0.8.10.7 (decided): a Character that takes or took part in a group can read the WHOLE conversation of that group,
 * including what was said before it joined (and, on rejoining, while it was away). This is the simpler of the two
 * real-world conventions and the one chosen: there is no time filter. The `timestamp` argument is kept only so that
 * callers stay unchanged; the participation intervals in the record (from/to) are kept as a history, not as a filter.
 * The record still decides WHICH groups belong to the Character, so a deleted group or one it left stays in its memory.
 */
export function characterWasGroupMemberAt(groupId: string, characterId: string, _timestamp: string): boolean {
    return characterHasGroupHistory(groupId, characterId);
}

export function characterHasGroupHistory(groupId: string, characterId: string): boolean {
    return Boolean(membershipFile.groups[groupId]?.members[characterId]?.length);
}

/**
 * v0.8.10.3.6: the Character's own record of its participation in groups managed by Akane Chat, kept from what the
 * Character itself observed (chat.sync / bootstrap). Memory uses it to know which group conversations the Character
 * experienced, so a group deleted in Akane Chat (or one the Character was removed from) stays in its memory.
 * Since v0.8.10.7 the intervals are history only, see characterWasGroupMemberAt. Returns whether anything changed.
 */
export function recordGroupParticipation(groupId: string, title: string, characterId: string, participating: boolean, options: { at?: string } = {}): boolean {
    if (!/^[A-Za-z0-9_-]{1,80}$/u.test(groupId) || !characterId) return false;
    const at = options.at ?? new Date().toISOString();
    const entry = membershipFile.groups[groupId] ?? { title: title || groupId, members: {} };
    if (!withParticipation(entry, title, characterId, participating, at, !membershipFile.groups[groupId])) return false; // T191 (T54): group-participation.ts
    if (!Object.keys(entry.members).length && !membershipFile.groups[groupId]) return false;
    membershipFile.groups[groupId] = entry;
    atomicWrite(MEMBERSHIP_PATH, membershipFile);
    return true;
}

/** Groups the Character has ever participated in (current or past), from its own participation record. */
export function groupHistoryIdsFor(characterId: string): string[] {
    if (!membershipFile?.groups) return [];
    return Object.keys(membershipFile.groups).filter((groupId) => Boolean(membershipFile.groups[groupId]?.members[characterId]?.length));
}

export function getGroupHistoryTitle(groupId: string): string | undefined {
    const title = membershipFile.groups[groupId]?.title;
    return typeof title === "string" && title.trim() ? title : undefined;
}

export function configPaths(): { settings: string; characters: string; models: string; features: string; membership: string } {
    // v0.8.15.26: its own card only (data/characters/<own Character ID>.png); the server never runs without the ID.
    const characterId = ownCharacterId();
    if (!characterId) throw new Error("This Character's ID is not set, so its own card is not known.");
    return {
        settings: SETTINGS_PATH,
        characters: `${path.join(CHARACTER_DIR, ownCardFile(characterId))}#data.extensions.yaori`,
        models: MODELS_PATH,
        features: FEATURES_PATH,
        membership: MEMBERSHIP_PATH,
    };
}

/** v0.8.15.169: `syntheticSince` as stored (an ISO-8601 date and time), or undefined when absent. */
function normalizeSyntheticSince(value: unknown): string | undefined {
    if (value === undefined || value === null || (typeof value === "string" && !value.trim())) return undefined;
    if (typeof value !== "string") throw new Error("syntheticSince must be an ISO-8601 date and time.");
    const ms = /^\d{4}-\d{2}-\d{2}T/u.test(value.trim()) ? Date.parse(value.trim()) : Number.NaN;
    if (!Number.isFinite(ms)) throw new Error("syntheticSince must be an ISO-8601 date and time.");
    return new Date(ms).toISOString();
}
