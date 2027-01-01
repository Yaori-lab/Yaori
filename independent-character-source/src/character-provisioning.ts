import { mkdirSync, rmSync } from "node:fs";
import { requiredStoredJson, storedJson, storedOneOf, storedShape } from "./stored-file.ts";
import { storedRagDocuments } from "./rag-index.ts";
import path from "node:path";
import {
    cardCharacterBook,
    DEFAULT_TYPING_SECONDS_PER_CHARACTER,
    initializeCharacterCardFromTemplate,
    normalizeTypingSecondsPerCharacter,
    updateCharacterCardInPng,
    validateName,
    valuesField,
    type CharacterCardYaoriConfig,
} from "./character-card.ts";
import { checkCardFieldsUpdate } from "./card-fields.ts"; // T339: the nickname and the greetings, checked as the editor's
import { characterType, loadedCardCognition, newCharacterCognitionDefaults, normalizeCognitionOverrides } from "./cognition.ts";
import { placeWrittenSync, replaceFileDurableSync, writeFileDurableSync } from "./durable-file.ts";
import { lorebookEntries } from "./lorebook-entries.ts";
import { storedCharacterCard } from "./stored-card.ts";
import { validatedPersonas } from "./persona.ts"; // T132
import { fitCardFilePicture, MAX_CHARACTER_PICTURE_BYTES } from "./character-picture.ts"; // v0.8.19.73

/**
 * First registration of a newly created Independent Character (v0.8.9.3.1).
 *
 * Akane Chat creates a new Character folder from IC-Source and leaves character-provision.json with what the
 * user chose (ID, name, birth date, type, ...). Akane Chat never writes the Character Card: on first start the
 * Character creates its own card from assets/default-character.png and removes the request. The type chosen
 * here is fixed afterwards (later edits cannot change it).
 *
 * Runs before config/handshake are imported (they need the card to exist). Only character-card.ts is used.
 */
export const PROVISION_FILE = "character-provision.json";
/** v0.8.10.12: optional SillyTavern Character Card (PNG) chosen when the Character was created in Akane Chat. */
export const PROVISION_CARD_FILE = "character-provision.png";
const PRE_CYBERIZATION = new Set(["male", "female", "diverse"]);
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/u;
const REQUEST_FIELDS = new Set(["schemaVersion", "id", "name", "birthDate", "sex", "preCyberizationSex", "description", "personality", "firstMes", "scenario", "nickname", "alternateGreetings", "groupOnlyGreetings", "settings", "historyImport", "producer"]);
/**
 * A Character created to receive imported chat history (D4C, the SillyTavern migration) never greets: its individual
 * chat is empty only until the history arrives. The fact is kept here, in the Character's own data, from provisioning on.
 */
export const FIRST_MESSAGE_FILE = path.join("data", "first-message.json");
export function firstMessageGreetingSettled(root: string): boolean {
    // v0.8.22.23 (R10): through the one entry: not settled only when there is no record (one that could not be read was "not settled", and the Character greeted)
    return storedJson(path.join(root, FIRST_MESSAGE_FILE), storedFirstMessage) !== null;
}
/** The record as settleFirstMessageGreeting writes it. */
const storedFirstMessage = storedShape<{ schemaVersion: 1; greeted: true; reason: string }>({ schemaVersion: storedOneOf(1), greeted: storedOneOf(true), reason: "string" });
function settleFirstMessageGreeting(root: string, reason: string): void {
    const file = path.join(root, FIRST_MESSAGE_FILE), temp = `${file}.${process.pid}.tmp`;
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileDurableSync(temp, `${JSON.stringify({ schemaVersion: 1, greeted: true, reason }, null, 2)}\n`, "utf8");
    placeWrittenSync(temp, file);
}
// v0.8.18.11: no imageModel (the image model is the AI model's: Gold Experience gives it with the entry's settings, modelDetails)
const SETTINGS_FIELDS = new Set(["model", "cognition", "webSearch", "reproductive", "cardSystemPrompt", "cardPostHistoryInstructions", "activeContextHover", "cardGreetingChoice", "modelFollowsDefault", "typingSecondsPerCharacter", "values"]);

export type ProvisionRequest = {
    schemaVersion: 1;
    id: string;
    name: string;
    /** v0.8.13.22: optional. */
    birthDate?: string;
    sex: string;
    preCyberizationSex?: string;
    description?: string;
    /** v0.8.10.13: card personality / first_mes; may be empty. When given they replace the SillyTavern card's values. */
    personality?: string;
    firstMes?: string;
    /** T339: the card's scenario, nickname, other greetings and group-only greetings typed in the form; when given they replace the card's (an empty nickname: none). */
    scenario?: string;
    nickname?: string;
    alternateGreetings?: string[];
    groupOnlyGreetings?: string[];
    /**
     * v0.8.10.18: the settings chosen in Gold Experience (already checked there). When given they are the new
     * Character's settings and win over those of a Yaori card (the form was prefilled from it).
     */
    settings?: ProvisionSettings;
    /** Created by D4C to receive imported chat history: the Character never greets (FIRST_MESSAGE_FILE). */
    historyImport?: true;
    /**
     * v0.8.13.59: the USER the Character belongs to for now (its producer; v0.8.15.134, before "owner"; see
     * CharacterCardYaoriConfig.producer). Written into its card with the rest of its profile.
     */
    producer?: { id: string; name?: string };
};
export type ProvisionSettings = Pick<CharacterCardYaoriConfig, "model" | "cognition" | "webSearch" | "reproductive" | "cardSystemPrompt" | "cardPostHistoryInstructions" | "activeContextHover" | "cardGreetingChoice" | "modelFollowsDefault" | "typingSecondsPerCharacter" | "values">;

function validDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
    const [y, m, d] = value.split("-").map(Number);
    const date = new Date(Date.UTC(y!, m! - 1, d!));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m! - 1 && date.getUTCDate() === d;
}

/** v0.8.22.87 (R24, T54: validateProvisionRequest, 65, by its parts): a JSON object of the request's fields, its schema and the Character's ID. */
function requestObject(value: unknown): Record<string, unknown> & { id: string } {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${PROVISION_FILE} must be a JSON object.`);
    const input = value as Record<string, unknown>;
    for (const key of Object.keys(input)) if (!REQUEST_FIELDS.has(key)) throw new Error(`${PROVISION_FILE}: unknown field '${key}'.`);
    if (input.schemaVersion !== 1) throw new Error(`${PROVISION_FILE}: schemaVersion must be 1.`);
    if (typeof input.id !== "string" || !ID_PATTERN.test(input.id)) throw new Error(`${PROVISION_FILE}: id is invalid.`);
    return input as Record<string, unknown> & { id: string };
}

/** v0.8.22.87 (R24): the name (1-80 characters, trimmed). */
function requestName(input: Record<string, unknown>): string {
    const name = typeof input.name === "string" ? input.name.trim() : "";
    validateName(name, `${PROVISION_FILE}:`); // R13: the one rule of a name (character-card.ts)
    return name;
}

/** v0.8.13.22: the birth date is optional (absent or empty); when given it must be a real date. */
function requestBirthDate(input: Record<string, unknown>): string {
    const birthDate = input.birthDate === undefined ? "" : input.birthDate;
    if (typeof birthDate !== "string" || (birthDate !== "" && !validDate(birthDate))) throw new Error(`${PROVISION_FILE}: birthDate must be YYYY-MM-DD or empty.`);
    return birthDate;
}

/** v0.8.22.87 (R24): the sex before cyberization, only for a prosthetic Character. */
function checkPreCyberizationSex(input: Record<string, unknown>): void {
    if (input.preCyberizationSex === undefined) return;
    if (input.sex !== "prosthetic" || typeof input.preCyberizationSex !== "string" || !PRE_CYBERIZATION.has(input.preCyberizationSex)) {
        throw new Error(`${PROVISION_FILE}: preCyberizationSex is only for prosthetic and must be male, female or diverse.`);
    }
}

/** The card's texts that may be given (each a string, of any length: v0.8.22.109; it was at most 200,000 characters). */
const CARD_TEXT_FIELDS = ["description", "personality", "firstMes", "scenario", "nickname"] as const; // T339: the scenario and the nickname
/** T339: the card's lists of texts that may be given (the other greetings, the group-only greetings). */
const CARD_LIST_FIELDS = ["alternateGreetings", "groupOnlyGreetings"] as const;

/** v0.8.22.87 (R24): the card's texts, when given (T339: the greetings by the editor's check, card-fields.ts). */
function checkCardTexts(input: Record<string, unknown>): void {
    for (const key of CARD_TEXT_FIELDS) {
        if (input[key] !== undefined && typeof input[key] !== "string") {
            throw new Error(`${PROVISION_FILE}: ${key} must be a string.`);
        }
    }
    try { checkCardFieldsUpdate(Object.fromEntries(CARD_LIST_FIELDS.map((key) => [key, input[key]]))); }
    catch (error) { throw new Error(`${PROVISION_FILE}: ${(error as Error).message}`); }
}

/** v0.8.22.87 (R24): the settings chosen in Gold Experience, when given: known fields, each of its kind. */
function checkSettings(value: unknown): void {
    if (value === undefined) return;
    const settings = settingsObject(value);
    checkObjectSettings(settings);
    checkScalarSettings(settings);
}

/** v0.8.22.87 (R24): the settings as an object of known fields; the model, when given, a string. */
function settingsObject(value: unknown): Record<string, unknown> {
    const settings = value as Record<string, unknown>;
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw new Error(`${PROVISION_FILE}: settings must be an object.`);
    for (const key of Object.keys(settings)) if (!SETTINGS_FIELDS.has(key)) throw new Error(`${PROVISION_FILE}: unknown settings field '${key}'.`);
    if (settings.model !== undefined && typeof settings.model !== "string") throw new Error(`${PROVISION_FILE}: settings.model must be a string.`);
    return settings;
}

/** v0.8.22.87 (R24): the settings that are objects (cognition, the body). */
function checkObjectSettings(settings: Record<string, unknown>): void {
    for (const key of ["cognition", "reproductive"]) {
        if (settings[key] !== undefined && (!settings[key] || typeof settings[key] !== "object" || Array.isArray(settings[key]))) throw new Error(`${PROVISION_FILE}: settings.${key} must be an object.`);
    }
}

/** v0.8.22.87 (R24): the switches and the typing speed. */
function checkScalarSettings(settings: Record<string, unknown>): void {
    for (const key of ["webSearch", "cardSystemPrompt", "cardPostHistoryInstructions", "activeContextHover", "cardGreetingChoice", "modelFollowsDefault"]) { // T339: how a new chat starts, the AI model following the default
        if (settings[key] !== undefined && typeof settings[key] !== "boolean") throw new Error(`${PROVISION_FILE}: settings.${key} must be a boolean.`);
    }
    if (settings.typingSecondsPerCharacter !== undefined && (typeof settings.typingSecondsPerCharacter !== "number" || !Number.isFinite(settings.typingSecondsPerCharacter))) {
        throw new Error(`${PROVISION_FILE}: settings.typingSecondsPerCharacter must be a number.`);
    }
}

/** v0.8.22.87 (R24): the USER the Character belongs to, when given (an empty name is left out). */
function requestProducer(value: unknown): { id: string; name?: string } | undefined {
    if (value === undefined) return undefined;
    const raw = value as { id?: unknown; name?: unknown } | null;
    if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || !/^[A-Za-z0-9_-]{1,80}$/u.test(raw.id)) throw new Error(`${PROVISION_FILE}: producer.id must be a USER ID.`);
    if (raw.name !== undefined && typeof raw.name !== "string") throw new Error(`${PROVISION_FILE}: producer.name must be a string.`);
    return { id: raw.id, ...(typeof raw.name === "string" && raw.name.trim() ? { name: raw.name } : {}) };
}

/** v0.8.22.87 (R24): the given texts as they are (the sex before cyberization, the card's texts; T339: and its lists of greetings). */
function givenTexts(input: Record<string, unknown>): Partial<Record<"preCyberizationSex" | typeof CARD_TEXT_FIELDS[number], string> & Record<typeof CARD_LIST_FIELDS[number], string[]>> {
    return Object.fromEntries((["preCyberizationSex", ...CARD_TEXT_FIELDS, ...CARD_LIST_FIELDS] as const).filter((key) => input[key] !== undefined).map((key) => [key, structuredClone(input[key])]));
}
/** T339: the card's fields the request gives, as the card's update (what it does not give is left as the card has it). */
function requestedCardFields(request: ProvisionRequest): Pick<ProvisionRequest, "personality" | "firstMes" | "scenario" | "nickname" | "alternateGreetings" | "groupOnlyGreetings"> {
    const keys = ["personality", "firstMes", "scenario", "nickname", "alternateGreetings", "groupOnlyGreetings"] as const;
    return Object.fromEntries(keys.filter((key) => request[key] !== undefined).map((key) => [key, request[key]]));
}

export function validateProvisionRequest(value: unknown): ProvisionRequest {
    const input = requestObject(value);
    const name = requestName(input);
    const birthDate = requestBirthDate(input);
    const sex = characterType(input.sex, PROVISION_FILE); // v0.8.15.26: the one check of the type (cognition.ts)
    checkPreCyberizationSex(input);
    checkCardTexts(input);
    checkSettings(input.settings);
    if (input.historyImport !== undefined && input.historyImport !== true) throw new Error(`${PROVISION_FILE}: historyImport must be true when given.`);
    const producer = requestProducer(input.producer);
    return {
        schemaVersion: 1, id: input.id, name, ...(birthDate ? { birthDate } : {}), sex, ...givenTexts(input),
        ...(input.settings !== undefined ? { settings: structuredClone(input.settings) as ProvisionSettings } : {}),
        ...(input.historyImport === true ? { historyImport: true as const } : {}),
        ...(producer ? { producer } : {}),
    };
}

/**
 * v0.8.10.18: the settings from Gold Experience as card settings. The model is kept only when this Character's
 * models.json offers it (otherwise the default is used); cognition is normalized for the type; body settings never for AI.
 */
export function chosenSettings(settings: ProvisionSettings, sex: string, modelsFile: unknown): Partial<CharacterCardYaoriConfig> {
    const models = (modelsFile as { models?: Array<{ id?: unknown; selectable?: unknown }> })?.models ?? [];
    const modelKnown = typeof settings.model === "string" && models.some((model) => model.id === settings.model && model.selectable !== false);
    const cognition = normalizeCognitionOverrides(sex, settings.cognition, false);
    return {
        ...(modelKnown ? { model: settings.model } : {}),
        ...(cognition ? { cognition } : {}),
        webSearch: settings.webSearch !== false,
        ...(settings.reproductive && sex !== "ai" ? { reproductive: structuredClone(settings.reproductive) } : {}),
        ...(settings.cardSystemPrompt === true ? { cardSystemPrompt: true } : {}),
        ...(settings.cardPostHistoryInstructions === true ? { cardPostHistoryInstructions: true } : {}),
        ...displaySettings(settings),
        ...(settings.modelFollowsDefault === true ? { modelFollowsDefault: true } : {}), // T339: [Auto] of Cognition / Memory checked in the form
        ...valuesField(settings.values), // v0.8.19.227
    };
}

/** v0.8.19.227: the values of a card read in; a card whose values are not a list of texts brings none (as a setting it does not have). */
function cardValues(values: unknown): { values?: string[] } {
    try { return valuesField(values); } catch { return {}; }
}

/**
 * T132: the personas of a Yaori card come along. A persona's AI model that this installation cannot give (as the card's own model)
 * is left out of it (it uses the card's). A list that is still not one of personas of the new Character (its ID characterId, not
 * the card's old ID) is an error naming the card (R10: the stored card's wrong shape; R27: the new Character never loses the list
 * without a word), thrown to the provisioning that read the card, before the new card is written.
 */
function cardPersonas(source: CharacterCardYaoriConfig, characterId: string, sex: string, known: (id: string) => boolean): Pick<CharacterCardYaoriConfig, "personas"> {
    if (source.personas === undefined) return {};
    const personas = Array.isArray(source.personas)
        ? source.personas.map((persona) => persona && typeof persona === "object" && typeof persona.model === "string" && !known(persona.model) ? withoutModel(persona) : persona)
        : source.personas;
    const kept = validatedPersonas(personas, { id: characterId, sex }, known, "the Character Card extensions.yaori");
    return kept ? { personas: kept } : {};
}
function withoutModel<T extends { model?: unknown }>(persona: T): Omit<T, "model"> {
    const { model: _model, ...rest } = persona;
    return rest;
}

/** v0.8.11.3: the Active Context hover switch (T280: and how a new chat starts) and the typing speed (clamped; the default, 0.1 s since v0.8.19.48, is left absent). */
function displaySettings(source: Pick<CharacterCardYaoriConfig, "activeContextHover" | "cardGreetingChoice" | "typingSecondsPerCharacter">): Partial<CharacterCardYaoriConfig> {
    let typing: number | undefined;
    try { typing = normalizeTypingSecondsPerCharacter(source.typingSecondsPerCharacter); } catch { typing = undefined; }
    return {
        ...(source.activeContextHover === true ? { activeContextHover: true } : {}),
        ...(source.cardGreetingChoice === true ? { cardGreetingChoice: true } : {}), // T280: how a new chat starts (a Yaori card's)
        ...(typing !== undefined && typing !== DEFAULT_TYPING_SECONDS_PER_CHARACTER ? { typingSecondsPerCharacter: typing } : {}),
    };
}

/** Provider -> API key variable (same as api-keys.ts GLOBAL_API_KEY_ENVS; repeated here so nothing else is imported). */
const PROVIDER_KEY_ENVS: Record<string, string> = { sakana: "SAKANA_API_KEY", openai: "OPENAI_API_KEY", anthropic: "ANTHROPIC_API_KEY", google: "GEMINI_API_KEY", meta: "META_API_KEY", xai: "XAI_API_KEY", mistral: "MISTRAL_API_KEY", deepseek: "DEEPSEEK_API_KEY", moonshot: "MOONSHOT_API_KEY" };

/**
 * A new Character's model. models.json marks each provider's default with defaultCharacterModel. v0.8.10.10: the
 * provider is the first one (models.json order, not disabled) whose API key this Character has; its marked default
 * (or its first model) is used. Without any key, the first marked default as before. v0.8.19.57: within that provider only the
 * models of a key it has (Sakana's subscription and pay-as-you-go keys: Namazu with the pay-as-you-go key alone, not Fugu Max).
 */
export function defaultCharacterModel(modelsFile: unknown, env: Readonly<Record<string, string | undefined>> = process.env): string {
    const file = modelsFile as { disabledProviders?: unknown; models?: Array<{ id?: unknown; provider?: unknown; apiKeyEnv?: unknown; selectable?: unknown; defaultCharacterModel?: unknown }> };
    const models = file?.models ?? [];
    const disabled = new Set(Array.isArray(file?.disabledProviders) ? file.disabledProviders : []);
    const selectable = models.filter((model) => typeof model.id === "string" && model.selectable !== false && !disabled.has(model.provider));
    const hasKey = (model: (typeof selectable)[number]) => {
        const name = typeof model.apiKeyEnv === "string" ? model.apiKeyEnv : PROVIDER_KEY_ENVS[String(model.provider)];
        return Boolean(name && env[name]?.trim());
    };
    const provider = selectable.find(hasKey)?.provider;
    const pool = provider === undefined ? selectable : selectable.filter((model) => model.provider === provider && hasKey(model));
    const chosen = pool.find((model) => model.defaultCharacterModel === true) ?? pool[0];
    if (!chosen) throw new Error("config/models.json has no selectable model for a new Character.");
    return chosen.id as string;
}

/**
 * v0.8.10.16: created from a Yaori Character Card (one exported from Yaori): its Yaori settings come along — model
 * (when this installation has it), cognition / memory, Web Search, body settings (same type only) and the card
 * instruction switches. Not taken over: the ID, the old API key variable names (they belong to the old ID) and
 * Fork / lineage (it names other Characters). Birth date and type are the ones chosen in the form. T132: characterId is the new
 * Character's ID (its personas are checked against it).
 */
export function inheritedYaoriSettings(source: CharacterCardYaoriConfig | undefined, characterId: string, sex: string, modelsFile: unknown): Partial<CharacterCardYaoriConfig> | null {
    if (!source || typeof source !== "object") return null;
    const models = (modelsFile as { models?: Array<{ id?: unknown; selectable?: unknown }> })?.models ?? [];
    const known = (id: string): boolean => models.some((model) => model.id === id && model.selectable !== false);
    const modelKnown = typeof source.model === "string" && known(source.model);
    // v0.8.15.9: a setting the card does not have gets the new-Character default.
    const cognition = loadedCardCognition(sex, source.cognition);
    return {
        ...(modelKnown ? { model: source.model } : {}),
        ...(cognition ? { cognition } : {}),
        ...(typeof source.webSearch === "boolean" ? { webSearch: source.webSearch } : {}),
        ...(source.reproductive && source.sex === sex ? { reproductive: structuredClone(source.reproductive) } : {}),
        ...(source.cardSystemPrompt === true ? { cardSystemPrompt: true } : {}),
        ...(source.cardPostHistoryInstructions === true ? { cardPostHistoryInstructions: true } : {}),
        ...displaySettings(source),
        ...cardValues(source.values), // v0.8.19.227: its values come along
        ...cardPersonas(source, characterId, sex, known),
    };
}

/**
 * v0.8.15.26: whether this Character's own card, data/characters/<ID>.png, already exists. It is the only file looked at
 * (a Character reads only its own card). An own card that cannot be read, or that is another Character's, is an error
 * naming the file, never skipped.
 */
function ownCardExists(cardsDir: string, characterId: string): boolean {
    const cardFile = `${characterId}.png`;
    const filePath = path.join(cardsDir, cardFile);
    const card = storedCharacterCard(filePath); // v0.8.22.37: the one reader of a card as stored data (its error names the file)
    if (!card) return false;
    if (card.yaoriConfig?.id !== characterId) throw new Error(`data/characters/${cardFile} already exists but is not this Character's card.`);
    return true;
}

/**
 * v0.8.22.28 (R10): the request this Character is created from (written by Heaven's Door), through the one entry with its
 * own check as the shape; null only when there is no request. One that is there and cannot be read is an error that names
 * the file, and the start fails.
 */
function storedProvisionRequest(root: string, characterId: string): ProvisionRequest | null {
    const request = storedJson(path.join(root, PROVISION_FILE), validateProvisionRequest);
    if (request && request.id !== characterId) throw new Error(`${PROVISION_FILE} is for ${request.id}, but this Character runs as ${characterId}.`);
    return request;
}
/**
 * v0.8.22.28 (R10): what the first registration reads of config/models.json, as a shape for the entry: the models a new
 * Character can be given (the start reads and checks the whole file right after, config.ts).
 */
const STORED_PROVISIONING_MODELS = storedShape<{ disabledProviders?: string[]; models: Array<{ id: string; provider: string; apiKeyEnv?: string; selectable?: boolean; defaultCharacterModel?: boolean }> }>({
    "disabledProviders?": ["string"],
    models: [{ id: "string", provider: "string", "apiKeyEnv?": "string", "selectable?": "boolean", "defaultCharacterModel?": "boolean" }],
});
type ProvisionCardSource = { template: string; description: string | undefined; inherited: Partial<CharacterCardYaoriConfig> | null };
/**
 * Where the new card's picture and text come from. v0.8.10.12: created from a SillyTavern / RisuAI Character Card: its picture
 * and every card field (personality, scenario, greetings, ...) are kept; the name, description and Yaori settings chosen in
 * Akane Chat are written into it. Without one, or when it cannot be read, the default card.
 */
function provisionCardSource(root: string, characterId: string, request: ProvisionRequest, modelsFile: unknown): ProvisionCardSource {
    const cardPath = path.join(root, PROVISION_CARD_FILE);
    const source: ProvisionCardSource = { template: path.join(root, "assets", "default-character.png"), description: request.description, inherited: null };
    // v0.8.22.37 (R10): the default card only when no card was given; a card that was given and cannot be read is an error
    // naming it (the default card took its place, with a warning).
    const card = storedCharacterCard(cardPath);
    if (!card) return source;
    source.template = cardPath; source.description ??= card.description;
    source.inherited = inheritedYaoriSettings(card.yaoriConfig, characterId, request.sex, modelsFile);
    return source;
}
/** The new card's Yaori settings: chosen in Gold Experience, else a Yaori card's own, else the new-Character defaults. */
function provisionedConfig(characterId: string, request: ProvisionRequest, model: string, chosen: Partial<CharacterCardYaoriConfig> | null, inherited: Partial<CharacterCardYaoriConfig> | null): CharacterCardYaoriConfig {
    const config: CharacterCardYaoriConfig = {
        version: 1, enabled: true, id: characterId, ...(request.birthDate ? { birthDate: request.birthDate } : {}), model,
        sex: request.sex as CharacterCardYaoriConfig["sex"],
        // A Yaori card keeps its own settings; any other new Character starts with the new-Character defaults.
        ...(chosen ?? inherited ?? newCharacterCognitionDefaults(request.sex)),
        // T132: the personas of a Yaori card come along also when the settings were chosen in Gold Experience (it does not choose them).
        ...(inherited?.personas ? { personas: inherited.personas } : {}),
        ...(request.preCyberizationSex ? { preCyberizationSex: request.preCyberizationSex as CharacterCardYaoriConfig["preCyberizationSex"] } : {}),
        // v0.8.13.59: part of its own profile (a Yaori card's earlier producer is never taken over).
        ...(request.producer ? { producer: { ...request.producer } } : {}),
    };
    // v0.8.13.22: no reproductive settings without a birth date or while the type is not set (or for an AI).
    if (!request.birthDate || request.sex === "unspecified" || request.sex === "ai") delete config.reproductive;
    return config;
}
/** Says where the new Character's settings came from. */
function logProvisionedSettings(characterId: string, request: ProvisionRequest, chosen: Partial<CharacterCardYaoriConfig> | null, inherited: Partial<CharacterCardYaoriConfig> | null): void {
    if (chosen) console.log(`[Provisioning] ${characterId}: settings chosen in Gold Experience${chosen.model || !request.settings?.model ? "" : ` (AI model ${request.settings.model} is not available here; the default is used)`}`);
    else if (inherited) console.log(`[Provisioning] ${characterId}: Yaori settings taken over from the Character Card${inherited.model ? "" : " (its AI model is not available here; the default is used)"}`);
}
/** Writes the card; one that could not be written whole is taken away. */
function writeProvisionedCard(target: string, source: ProvisionCardSource, request: ProvisionRequest, config: CharacterCardYaoriConfig, characterId: string): void {
    try {
        initializeCharacterCardFromTemplate(source.template, target, request.name, source.description);
        updateCharacterCardInPng(target, {
            yaoriConfig: config, name: request.name, createdAt: Date.now() / 1000, // T280: creation_date (a card that has one keeps it)
            ...requestedCardFields(request), // T339: and the scenario, nickname and greetings (the ccv3 chunk is made when the card has none)
        });
        // v0.8.19.73 (a card read in from another system is fitted to the one size of a Character's picture)
        if (fitCardFilePicture(target)) console.log(`[Provisioning] ${characterId}: the card's picture was larger than ${MAX_CHARACTER_PICTURE_BYTES} bytes and was made smaller (the card's text is unchanged)`);
    } catch (error) {
        rmSync(target, { force: true });
        throw error;
    }
}
/**
 * Create this Character's card from a pending first-registration request. Returns the created card path, or
 * null when there is no request. A request whose card already exists is simply removed (idempotent restart).
 * v0.8.22.28 (R24): its steps are functions of their own (the request, the card it comes from, the settings, the writing).
 */
export function provisionCharacterIfRequested(root: string, characterId: string): string | null {
    const requestPath = path.join(root, PROVISION_FILE), cardPath = path.join(root, PROVISION_CARD_FILE);
    const request = storedProvisionRequest(root, characterId);
    if (!request) return null;
    const cardsDir = path.join(root, "data", "characters");
    // Settled before the card exists, so an interrupted first start never greets over imported history either.
    if (request.historyImport) settleFirstMessageGreeting(root, "historyImport");
    if (ownCardExists(cardsDir, characterId)) { rmSync(requestPath, { force: true }); rmSync(cardPath, { force: true }); return null; }
    const target = path.join(cardsDir, `${characterId}.png`);
    const modelsFile = requiredStoredJson(path.join(root, "config", "models.json"), STORED_PROVISIONING_MODELS);
    const model = defaultCharacterModel(modelsFile);
    const source = provisionCardSource(root, characterId, request, modelsFile);
    mkdirSync(cardsDir, { recursive: true }); // after what is read: a start stopped by a file that cannot be read leaves no empty folder
    // v0.8.10.18: settings chosen in Gold Experience win (the form was prefilled from a Yaori card).
    const chosen = request.settings ? chosenSettings(request.settings, request.sex, modelsFile) : null;
    const config = provisionedConfig(characterId, request, model, chosen, source.inherited);
    logProvisionedSettings(characterId, request, chosen, source.inherited);
    writeProvisionedCard(target, source, request, config, characterId);
    rmSync(requestPath, { force: true });
    rmSync(cardPath, { force: true });
    return target;
}

/**
 * v0.8.19.238 (the lorebook a card carries goes to the Character's RAG and works in every chat): the card's
 * character_book, when it has entries, becomes a RAG document of mode "keyword" (rag.ts, lorebook.ts), kept as the card has it.
 * Called once, after the card was created from a provisioning request (independent-character-entry.ts). Returns the
 * document's name, or null when the card carries no lorebook.
 */
export function placeCardLorebook(root: string, cardPath: string): string | null {
    const book = cardCharacterBook(cardPath);
    const count = lorebookEntries(book).length;
    if (!count) return null;
    const dir = path.join(root, "data", "rag"), entries = ragIndexDocuments(dir);
    const id = "card-lorebook", file = `${id}.json`;
    const name = `${bookName(book) || "character_book"}.json`;
    mkdirSync(path.join(dir, "files"), { recursive: true });
    writeFileDurableSync(path.join(dir, "files", file), `${JSON.stringify(book, null, 2)}\n`, "utf8");
    const documents = [...entries.filter((item) => (item as { id?: unknown })?.id !== id), { id, name, mode: "keyword", file, addedAt: new Date().toISOString() }];
    replaceFileDurableSync(path.join(dir, "index.json"), `${JSON.stringify({ version: 1, documents }, null, 2)}\n`, "utf8");
    console.log(`[Provisioning] the card's lorebook (${count} entries) was added to the RAG documents as ${name}`);
    return name;
}
/**
 * The documents listed in data/rag/index.json as they are (none when there is no list). A list that cannot be read is an error:
 * it is never written over (the documents of the new Character would leave it). Read here, not with rag.ts: a Character's first
 * start runs before its configuration is read, and rag.ts reads it.
 */
function ragIndexDocuments(dir: string): unknown[] {
    // v0.8.22.23 (R10): through the one entry, with the list's one shape (rag-index.ts, the same file as Heaven's Door's)
    const documents = storedJson(path.join(dir, "index.json"), storedRagDocuments);
    return documents === null ? [] : documents;
}
/** The name a character_book gives itself (a plain file name), or "". */
function bookName(book: unknown): string {
    const name = book && typeof book === "object" ? (book as { name?: unknown }).name : undefined;
    return typeof name === "string" ? name.replace(/[\\/:*?"<>|\u0000-\u001f]+/gu, " ").trim().slice(0, 100) : "";
}
