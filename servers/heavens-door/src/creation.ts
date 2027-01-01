import { randomBytes } from "node:crypto";
import { StoredDataError, storedJson, storedObject, storedText } from "./stored-file.ts";
import { folderPorts } from "./character-folder.ts";
import { storedFeatures } from "./features-file.ts";
import { storedRegistryOf } from "./registration-shape.ts";
import { VenueSettingsError, venueConfigOf, venueKindOf, venueValuesOf, type VenueValues } from "./venues/venue-values.ts"; // v0.8.18.10
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { startScriptShown } from "./console-windows.ts"; // T333
import { cardTexts, chosenImagePng, provisionCardPng, ProvisionCardError } from "./provision-card.ts";
import { creationValues, isAdultOn, newCharacterApiKeys, newCharacterOptions, normalizeCreationSettings, reproductiveLifecycleEnabled, SettingsError, type CreationSettings } from "./new-character-settings.ts";
import { localDateIn } from "./puberty-rules.ts";
import { heavensDoorTimeZone } from "./time-zone.ts"; // T330
import { placeWrittenSync, syncTreeSync } from "./durable-file.ts";
import { settleUnsettled, undoPlaced } from "./unsettled-registration.ts"; // v0.8.19.202
import { serviceSettings } from "./service-settings.ts";
import { characterTypeProblem } from "./cognition.ts";
import { creationBaseModels, creationEntries, ModelDetailsError } from "./creation-model-details.ts";
import { creationEmbeddingPending } from "./creation-embedding.ts";
import { creationImageServers } from "./creation-image.ts"; // v0.8.15.176
import { PENDING_IMAGE_MODELS_FILE, pendingImageModelsText, type ImageModelsChange } from "./image-server-choice.ts";
import { PENDING_EMBEDDING_FILE, pendingEmbeddingText, type PendingEmbedding } from "./embedding-choice.ts";
import { PENDING_MODEL_ENTRY_FILE, pendingEntriesText, withPendingEntries, type PendingModelEntry } from "./model-entry.ts";
import { firstFreeCharacterPort } from "./character-ports.ts"; // T256
import { cardFieldsUpdateOf, cardInfoOf, type CardFieldsUpdate, type CardInfo } from "./card-fields.ts"; // T339: the nickname and the greetings, checked as the editor's
import { CARD_KEYWORDS, cardData, decodeJson, rawCardMetadata } from "./character-card.ts"; // T339: a loaded card's information

/**
 * Gold Experience gives life to new Characters (v0.8.10.17; this was Akane Chat's "Add Character" up to 0.8.10.17).
 *
 * It copies the installed IC-Source (the same version as this installation) into a new Character folder, gives it a
 * free port and a new token, writes .env / character-local.json and the first-registration request
 * (character-provision.json, and character-provision.png when created from a Character Card, with a chosen picture or
 * with card option texts), then asks Akane Chat
 * to register the Character (registry, token, individual chat) and start it. Gold Experience never writes the
 * Character Card: the Character creates its own card from the request on its first start.
 * All or nothing: if Akane Chat does not register the Character, the new folder is removed again (v0.8.19.202: kept, marked, while
 * Akane Chat has not answered whether it registered it: unsettled-registration.ts).
 * v0.8.10.18: the request may carry `settings` (AI model, cognition / memory, Web Search, body, card options), checked
 * by new-character-settings.ts and passed on in character-provision.json; the Character writes them into its card.
 * v0.8.10.19: the request may also carry a chosen picture (`image`, the 2:3 crop as PNG) and the card options' texts
 * (`systemPrompt` / `postHistoryInstructions`, sent only when that option is checked). They go into
 * character-provision.png (provision-card.ts): the loaded card, or IC-Source's default card when none was loaded, with
 * the picture replaced and the texts written in; all its other card data is kept.
 */
export class CreationError extends Error {
    readonly status: number;
    readonly problems: Problem[];
    constructor(status: number, message: string, problems: Problem[] = []) { super(message); this.status = status; this.problems = problems; }
}
export type Problem = { code: string; params?: Record<string, string | number> };
const invalid = (message: string, problems: Problem[] = []) => new CreationError(400, message, problems);
const conflict = (message: string, problems: Problem[] = []) => new CreationError(409, message, problems);

export const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/u;
/** Names Windows reserves for devices (any case): a folder with such a name cannot be opened, so a Character could never start. */
export const WINDOWS_RESERVED_ID = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/iu;
const IC_PACKAGE = "yaori-independent-character";
const PRE_CYBERIZATION = new Set(["male", "female", "diverse"]);
// Never copied from the template into a new Character. Nothing of data/ is copied (v0.8.19.168: its README is gone), so private data
// left in an old template (cards, memories, chats, logs, ...) never reaches a new Character. v0.8.15.19: no USER
// cards (a Character knows the USERs only from Akane Chat).
const TEMPLATE_EXCLUDES = new Set([".env", "character-local.json", "character-provision.json", "character-provision.png", "character-pending-model.json", "character-pending-model-entry.json", "ownership", "node_modules"]); // v0.8.15.75: the entry request too
export function copiedFromTemplate(relative: string): boolean {
    if (!relative) return true;
    const parts = relative.split(/[\\/]/u);
    if (TEMPLATE_EXCLUDES.has(parts[0]!)) return false;
    if (parts.length === 1 && parts[0]!.startsWith(".") && parts[0] !== ".env.example") return false;
    if (parts[0] === "data" && parts.length >= 2) return false;
    return true;
}

export type CreateCharacterInput = { id: string; name: string; /** v0.8.13.22: "" = none. */ birthDate: string; sex: string; preCyberizationSex?: string; description?: string; personality?: string; firstMes?: string; /** T339: the card's scenario (and its nickname and greetings, CardFieldsUpdate), as the editor writes them. */ scenario?: string; historyImport?: true } & CardFieldsUpdate;
/** v0.8.10.12: a SillyTavern / RisuAI / Yaori Character Card (PNG) to create the Character from. */
export const PROVISION_CARD_FILE = "character-provision.png";

/**
 * A PNG that carries SillyTavern Character Card metadata (tEXt chara or ccv3). Only the structure is checked here; a card of any
 * size (v0.8.22.109, T87: it was at most 20 MB, so a card with long texts was refused).
 */
function sillyTavernCardPng(base64: unknown): Buffer {
    if (typeof base64 !== "string" || !base64) throw invalid("The Character Card is empty.");
    const png = Buffer.from(base64, "base64");
    if (png.length < 33 || !png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw invalid("The Character Card is not a PNG file.");
    for (let offset = 8; offset + 12 <= png.length;) {
        const length = png.readUInt32BE(offset), type = png.toString("latin1", offset + 4, offset + 8);
        if (offset + 12 + length > png.length) break;
        if (type === "tEXt") {
            const data = png.subarray(offset + 8, offset + 8 + length), zero = data.indexOf(0);
            const keyword = zero > 0 ? data.toString("latin1", 0, zero).toLowerCase() : "";
            if (keyword === "chara" || keyword === "ccv3") return png;
        }
        if (type === "IEND") break;
        offset += 12 + length;
    }
    throw invalid("This PNG has no SillyTavern Character Card data.");
}

/**
 * T339: what a Character Card loaded into the form carries besides its texts (the author's notes by language, the sources, the
 * dates), read as the editor reads a Character's card (card-fields.ts; ccv3 before chara). Nothing is written. A card that cannot
 * be read is refused (400).
 */
export function loadedCardInfo(base64: unknown): CardInfo {
    const png = sillyTavernCardPng(base64);
    try {
        const raw = rawCardMetadata(png), keyword = CARD_KEYWORDS.find((key) => raw.has(key));
        if (!keyword) throw new Error("it has no card data (ccv3 or chara)");
        return cardInfoOf(cardData(decodeJson(raw.get(keyword)!, `the Character Card#${keyword}`).payload), "the Character Card");
    } catch (error) { throw invalid(`The Character Card cannot be read: ${error instanceof Error ? error.message : String(error)}`); }
}

/**
 * v0.8.13.16: a new Character's ID when none is given. Random, and never one registered or with a folder (a BANned
 * Character keeps its folder), so a new Character never takes over the ID, and so what others remember of it, of another.
 * v0.8.22.21: the archive that versions up to 0.8.17.6 made is not read (nothing makes one now).
 */
export function newCharacterId(root: string, registered: string[]): string {
    const taken = new Set(registered.map((id) => id.toLowerCase()));
    for (;;) {
        const id = `chara-${randomBytes(3).toString("hex")}`;
        if (taken.has(id) || existsSync(path.join(root, id))) continue;
        return id;
    }
}

export function validateCreateInput(input: unknown): CreateCharacterInput {
    const value = (input ?? {}) as Record<string, unknown>;
    const id = createdId(value);
    const name = typeof value.name === "string" ? value.name.trim() : "";
    if (!name || name.length > 80) throw invalid("Name must be 1-80 characters.");
    const birthDate = createdBirthDate(value);
    const { sex, preCyberizationSex } = createdType(value);
    const texts = { ...createdCardTexts(value), ...createdCardFields(value) };
    // D4C (the SillyTavern migration) creates Characters that receive imported chat history: they never greet.
    if (value.historyImport !== undefined && value.historyImport !== true && value.historyImport !== false) throw invalid("historyImport must be a boolean.");
    return {
        id, name, birthDate, sex, ...(preCyberizationSex ? { preCyberizationSex } : {}), ...texts,
        ...(value.historyImport === true ? { historyImport: true as const } : {}),
    };
}

/** v0.8.22.99 (R24, T54: validateCreateInput, 40, by its parts): the new Character's ID ("" when none is given: it is made later). */
function createdId(value: Record<string, unknown>): string {
    // v0.8.13.16: an empty ID is made here (the form no longer asks for one); D4C still gives its own.
    const id = typeof value.id === "string" ? value.id.trim() : "";
    if (id && !ID_PATTERN.test(id)) throw invalid("Character ID must be 1-64 letters, digits, '-' or '_'.");
    if (WINDOWS_RESERVED_ID.test(id)) throw new CreationError(400, `Character ID ${id} is a name Windows reserves (CON, PRN, AUX, NUL, COM0-9, LPT0-9).`, [{ code: "idReserved", params: { id } }]);
    return id;
}

/** v0.8.22.99 (R24): the date of birth ("" when none is given). */
function createdBirthDate(value: Record<string, unknown>): string {
    const birthDate = typeof value.birthDate === "string" ? value.birthDate : "";
    // v0.8.13.22: optional; when given it must be a date.
    if (birthDate && (!/^\d{4}-\d{2}-\d{2}$/u.test(birthDate) || Number.isNaN(Date.parse(`${birthDate}T00:00:00Z`)))) throw invalid("Date of birth must be YYYY-MM-DD (or empty).");
    return birthDate;
}

/** v0.8.22.99 (R24): the type, and the sex before cyberization (a Prosthetic's alone). */
function createdType(value: Record<string, unknown>): { sex: string; preCyberizationSex: string | undefined } {
    const sex = typeof value.sex === "string" ? value.sex : "";
    // v0.8.15.26: the one check of the type (cognition.ts). The form always sends one ("unspecified" until chosen).
    const typeProblem = characterTypeProblem(sex, "The new Character");
    if (typeProblem !== null) throw invalid(typeProblem);
    const preCyberizationSex = typeof value.preCyberizationSex === "string" && value.preCyberizationSex ? value.preCyberizationSex : undefined;
    if (preCyberizationSex && (sex !== "prosthetic" || !PRE_CYBERIZATION.has(preCyberizationSex))) throw invalid("Pre-cyberization sex is only for Prosthetic.");
    return { sex, preCyberizationSex };
}

/** v0.8.22.99 (R24): the card's texts given (the description, personality and first message), each only when given, of any length (v0.8.22.109). */
function createdCardTexts(value: Record<string, unknown>): { description?: string; personality?: string; firstMes?: string } {
    const description = typeof value.description === "string" && value.description.trim() ? value.description : undefined;
    return { ...(description ? { description } : {}), ...createdGreetingTexts(value) };
}

/** v0.8.22.99 (R24): v0.8.10.13: card personality / first_mes; may be empty (the form was prefilled from a SillyTavern card, so it wins). */
function createdGreetingTexts(value: Record<string, unknown>): { personality?: string; firstMes?: string } {
    const personality = typeof value.personality === "string" ? value.personality : undefined;
    const firstMes = typeof value.firstMes === "string" ? value.firstMes : undefined;
    return { ...(personality !== undefined ? { personality } : {}), ...(firstMes !== undefined ? { firstMes } : {}) };
}

/**
 * T339: the card's scenario, nickname, other greetings and group-only greetings typed in the form, each only when given (the card's
 * own is then replaced, as the personality's). The nickname and the greetings by the editor's check (card-fields.ts); one of
 * another kind is refused.
 */
function createdCardFields(value: Record<string, unknown>): { scenario?: string } & CardFieldsUpdate {
    if (value.scenario !== undefined && typeof value.scenario !== "string") throw invalid("Character card scenario must be a text.");
    try { return { ...(value.scenario !== undefined ? { scenario: value.scenario } : {}), ...cardFieldsUpdateOf(value) }; }
    catch (error) { throw invalid(error instanceof Error ? error.message : String(error)); }
}

export type CreationPaths = {
    independentCharacters: string;
    independentCharacterSource: string;
    /** akane-chat/config/independent-characters.json (read only). */
    chatRegistryFile: string;
    /** Akane Chat, LLM Activity, Heaven's Door, Crazy Diamond, Gold Experience and D4C. */
    reservedPorts: number[];
};
export type ChatRegistration = { instanceId: string; port: number; started: boolean; startError?: string };

export type CreationDeps = {
    paths: CreationPaths;
    /** This installation's version; IC-Source must be the same. */
    version: string;
    isPortOpen(port: number): Promise<boolean>;
    chatRunning(): Promise<boolean>;
    /** Akane Chat's current URL, written to the new Character's AKANE_CHAT_BASE_URL. */
    chatBaseUrl(): string;
    /** Akane Chat registers the new Character (registry, token, individual chat) and starts it. */
    registerWithChat(instanceId: string): Promise<ChatRegistration>;
    /**
     * v0.8.13.59: Akane Chat's USERs and the USER active now. The new Character's producer (the one given, else the one
     * active now) goes into its first-registration request: the producer is part of the Character's own profile (its card), which it
     * declares to Akane Chat; Akane Chat does not set it.
     */
    chatUsers(): Promise<{ activeUserId: string; users: Array<{ id: string; name: string }> }>;
    /** Whether Akane Chat has this Character completely registered; null when it cannot be asked. */
    chatRegistration(instanceId: string): Promise<boolean | null>;
    retryDelayMs?: number;
    /** v0.8.13.27: the time zone a Character's age is counted in. T330: the zone of all chats, asked for the creation (creation-routes.ts); without one, the zone Akane Chat told last (time-zone.ts). */
    timeZone?: string;
    /** The environment a new Character inherits (API keys set there count as configured); process.env when absent. */
    env?: Readonly<Record<string, string | undefined>>;
};

/** Line by line, so Windows line endings (CRLF) are kept intact (same as Crazy Diamond). */
/**
 * v0.8.18.10 (Heaven's Door's full "+ Add" gets [Social networks and boards]): the request's `venues`
 * ([{ kind, url, token, domesticJapan?, syntheticNotice?, connect? }], from [Social networks and boards] of the form) checked as the
 * Character checks them (venues/venue-values.ts, its own file), as the .env values the new Character starts with. A token is
 * required (there is no saved one); `connect` false (the default) keeps it disconnected until [Connect], as in Akane Chat.
 */
export function venueEnvValues(raw: unknown): VenueValues {
    if (raw === undefined || raw === null) return {};
    if (!Array.isArray(raw) || raw.length > 4) throw invalid("venues must be a list of the places to join.");
    const values: VenueValues = {};
    for (const item of raw) Object.assign(values, oneVenueEnvValues(item));
    return values;
}
/** One venue of the request, checked as the Character checks it, as its .env values (T54: the part of venueEnvValues for one). */
function oneVenueEnvValues(item: unknown): VenueValues {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw invalid("Each venue must be an object.");
    const venue = item as Record<string, unknown>;
    try {
        venueKindOf(String(venue.kind ?? ""));
        if (venue.connect !== undefined && typeof venue.connect !== "boolean") throw new VenueSettingsError(400, "invalid_connect", "connect must be true or false.");
        return venueValuesOf(venueConfigOf({}, venue), venue.connect === true);
    } catch (error) { if (error instanceof VenueSettingsError) throw invalid(`venues: ${error.message}`); throw error; }
}
/** v0.8.18.10: a value written as the Character writes its own .env (own-env.ts envLine): quoted, \ and " escaped. */
function quotedEnvValue(value: string): string { return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`; }

export function upsertEnv(text: string, name: string, value: string): string {
    const newline = text.includes("\r\n") ? "\r\n" : "\n";
    const pattern = new RegExp(`^[ \\t]*${name}[ \\t]*=`, "u");
    let replaced = false;
    const lines = text.split(/\r?\n/u).flatMap((line) => {
        if (!pattern.test(line)) return [line];
        if (replaced) return [];
        replaced = true;
        return [`${name}=${value}`];
    });
    if (replaced) return lines.join(newline);
    return `${text.replace(/\s*$/u, "")}${newline}${name}=${value}${newline}`;
}

/** v0.8.22.21 (R10): Akane Chat's registration of the Characters, by its one description (registration-shape.ts); one that cannot be read is an error (it was "nobody is registered"). */
function registry(paths: CreationPaths): Array<{ instanceId: string; baseUrl: string }> {
    return storedRegistryOf(paths.chatRegistryFile).instances;
}
/** Ports already used by any installed or registered Character (character-local.json, .env, registry) or reserved. */
function usedPorts(paths: CreationPaths): Set<number> {
    const ports = new Set<number>(paths.reservedPorts);
    for (const entry of registry(paths)) { try { ports.add(Number(new URL(entry.baseUrl).port)); } catch { /* validated by Akane Chat */ } }
    const root = paths.independentCharacters;
    if (existsSync(root)) {
        for (const dir of readdirSync(root, { withFileTypes: true })) {
            if (!dir.isDirectory() || dir.name.startsWith(".")) continue;
            // v0.8.22.21 (R10): through the one entry (character-folder.ts): a file that cannot be read is an error, not a free port
            for (const port of folderPorts(path.join(root, dir.name))) ports.add(port);
        }
    }
    return ports;
}

/**
 * The optional producer of a new Character (D4C's migration: the persona's USER that wrote most in its chats). Gold
 * Experience's own screen never sends it (the producer is then the USER active in Akane Chat). v0.8.13.59: it must be one of
 * Akane Chat's USERs and goes into the Character's first-registration request (the Character keeps it).
 */
export function validateProducerUserId(input: unknown): string | undefined {
    const value = (input as { producerUserId?: unknown } | null)?.producerUserId;
    if (value === undefined) return undefined;
    if (typeof value !== "string" || !ID_PATTERN.test(value)) throw invalid("producerUserId must be a USER ID.");
    return value;
}

/**
 * Akane Chat's registration is idempotent, so a request whose answer was lost is simply repeated. Akane Chat
 * refusing (4xx) is final. When the answer stays unknown, Akane Chat is asked whether the Character is registered.
 */
async function registerReliably(deps: CreationDeps, instanceId: string, port: number): Promise<ChatRegistration> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
        try { return await deps.registerWithChat(instanceId); }
        catch (error) {
            if (error instanceof CreationError && error.status >= 400 && error.status < 500) throw error;
            lastError = error;
            await new Promise((resolve) => setTimeout(resolve, deps.retryDelayMs ?? 1000));
        }
    }
    const registered = await deps.chatRegistration(instanceId).catch(() => null);
    if (registered === true) return { instanceId, port, started: true };
    if (registered === false) throw new CreationError(502, `Akane Chat could not register the Character: ${lastError instanceof Error ? lastError.message : String(lastError)}`, [{ code: "chatRefused", params: { message: lastError instanceof Error ? lastError.message : String(lastError) } }]);
    throw new CreationError(503, `Akane Chat did not answer: ${lastError instanceof Error ? lastError.message : String(lastError)}`, [{ code: "chatUncertain" }]);
}

/**
 * v0.8.15.0: a new AI or Synthetic Character's first RAG documents (the Concierges and Butlers get the User Guide and
 * Roadmap), written into its folder as data/rag/ (rag.ts of the Character). Text or Markdown, of any size (v0.8.22.110; it was 5 MB each).
 * v0.8.15.13: the creation form gives them too (AI and Synthetic), at most MAX_RAG_DOCUMENTS.
 */
/**
 * v0.8.15.132 (PDF was asked for from the start; the reading is left to the AI model): a document may be a PDF (pdf: its bytes,
 * from contentBase64; content is then ""). It is stored as <id>.pdf and read by the Character's AI model when it starts
 * (rag-pdf.ts); until then it has no text, so it is a "search" document.
 */
export type RagInput = { id: string; name: string; mode: "always" | "search"; content: string; pdf?: Buffer };
const RAG_ID = /^[A-Za-z0-9_-]{1,64}$/u;
/** v0.8.15.13: documents given at creation (Heaven's Door adds more later), so that one request stays within its size limit. */
export const MAX_RAG_DOCUMENTS = 5;
export function validateRagInput(raw: unknown, sex: string): RagInput[] {
    if (raw === undefined || raw === null) return [];
    if (!Array.isArray(raw)) throw invalid("rag must be a list of documents.");
    if (raw.length && sex !== "ai" && sex !== "synthetic") throw invalid("RAG is only for AI and Synthetic Characters.");
    if (raw.length > MAX_RAG_DOCUMENTS) throw invalid(`At most ${MAX_RAG_DOCUMENTS} RAG documents can be given at creation.`);
    const seen = new Set<string>();
    return raw.map((item: Record<string, unknown>) => ragDocumentOf(item, seen));
}
/** v0.8.22.110 (R24: the map callback was 18 after T87 took its size checks; split by role, each as before): one document. */
function ragDocumentOf(item: Record<string, unknown>, seen: Set<string>): RagInput {
    const { id, name } = ragNameOf(item, seen), content = item?.content;
    if (item.mode !== "always" && item.mode !== "search") throw invalid(`RAG document ${name}: mode must be always or search.`);
    if (/\.pdf$/iu.test(name)) return { id, name, mode: "search", content: "", pdf: ragPdfOf(name, item?.contentBase64) };
    if (typeof content !== "string") throw invalid(`RAG document ${name} must be text.`); // of any size (v0.8.22.110, T87)
    return { id, name, mode: item.mode, content };
}
/** A document's id (new among those given) and its file name (.md, .txt or .pdf, at most 120 characters). */
function ragNameOf(item: Record<string, unknown>, seen: Set<string>): { id: string; name: string } {
    const id = String(item?.id ?? ""), name = String(item?.name ?? "").trim();
    if (!RAG_ID.test(id) || seen.has(id)) throw invalid(`RAG document id ${id} is invalid or repeated.`);
    seen.add(id);
    if (!/\.(?:md|txt|pdf)$/iu.test(name) || name.length > 120) throw invalid(`RAG document ${name} must be a .md, .txt or .pdf file name.`);
    return { id, name };
}
/** A PDF given at creation: base64 that starts with %PDF- (of any size: v0.8.22.110, T87). */
function ragPdfOf(name: string, encoded: unknown): Buffer {
    if (typeof encoded !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/u.test(encoded)) throw invalid(`RAG document ${name} must be given as base64 (contentBase64).`);
    const pdf = Buffer.from(encoded, "base64");
    if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") throw invalid(`RAG document ${name} must be a PDF.`);
    return pdf;
}
/** The same local estimate as the Character (cognition-context.ts estimateInputTokens) and Heaven's Door. */
export function estimateTokens(text: string): number {
    let ascii = 0, other = 0;
    for (const c of text) { if (c.codePointAt(0)! < 128) ascii++; else other++; }
    return Math.ceil(ascii / 3 + other * 1.5);
}
/**
 * v0.8.15.13: the "always" documents in their order, as long as their total fits limitTokens (the rule the Character
 * applies when it speaks); one that does not fit is kept as a "search" document, as Heaven's Door adds it.
 */
export function fitRagDocuments(documents: readonly RagInput[], limitTokens: number): RagInput[] {
    let used = 0;
    return documents.map((document) => {
        if (document.mode !== "always") return document;
        const cost = estimateTokens(document.content);
        if (used + cost > limitTokens) return { ...document, mode: "search" as const };
        used += cost;
        return document;
    });
}
function writeRagDocuments(folder: string, documents: readonly RagInput[], now: string): void {
    if (!documents.length) return;
    const dir = path.join(folder, "data", "rag");
    mkdirSync(path.join(dir, "files"), { recursive: true });
    const entries = documents.map((document) => {
        const file = `${document.id}${document.pdf ? ".pdf" : /\.txt$/iu.test(document.name) ? ".txt" : ".md"}`;
        if (document.pdf) writeFileSync(path.join(dir, "files", file), document.pdf);
        else writeFileSync(path.join(dir, "files", file), document.content, "utf8");
        return { id: document.id, name: document.name, mode: document.mode, file, addedAt: now };
    });
    writeFileSync(path.join(dir, "index.json"), `${JSON.stringify({ version: 1, documents: entries }, null, 2)}\n`, "utf8");
}

let busy = false;
// T333: startScript (not started): the new Character's start script on this device, for the screen to tell
type CreatedCharacter = { instanceId: string; name: string; port: number; directory: string; started: boolean; startError?: string; startScript?: string };
/** What the form sent, each part checked on its own (nothing of the installation is read yet). */
type CreationRequest = { input: CreateCharacterInput; producerUserId: string | undefined; ragDocuments: RagInput[]; card: Buffer | null; image: Buffer | null; texts: ReturnType<typeof cardTexts>; venueValues: VenueValues };
/** The model settings the form asks for: the card's settings and the requests the new Character applies at its first start. */
type ModelRequests = { settings: CreationSettings | undefined; modelEntries: PendingModelEntry[]; embedding: PendingEmbedding | null; imageServers: ImageModelsChange | null };

/** The request's own checks: the Character, its producer, its RAG documents, the card, the chosen picture and the card texts, its venues. */
function readCreationRequest(rawInput: unknown): CreationRequest {
    const raw = (rawInput ?? {}) as { rag?: unknown; card?: unknown; image?: unknown; venues?: unknown };
    const input = validateCreateInput(rawInput);
    const producerUserId = validateProducerUserId(rawInput);
    const ragDocuments = validateRagInput(raw.rag, input.sex);
    const given = (value: unknown) => !(value === undefined || value === null || value === "");
    const card = given(raw.card) ? sillyTavernCardPng(raw.card) : null;
    // v0.8.10.19: the chosen picture and the card options' texts.
    let image: Buffer | null = null, texts: ReturnType<typeof cardTexts>;
    try {
        image = given(raw.image) ? chosenImagePng(raw.image) : null;
        texts = cardTexts(rawInput);
    } catch (error) { if (error instanceof ProvisionCardError) throw invalid(error.message, error.problems); throw error; }
    return { input, producerUserId, ragDocuments, card, image, texts, venueValues: venueEnvValues(raw.venues) }; // v0.8.18.10: the venues
}

/** IC-Source, the template of every new Character: there, an Independent Character package of this version, with what a creation needs. */
function checkedTemplate(deps: CreationDeps): string {
    const template = deps.paths.independentCharacterSource;
    // v0.8.22.21 (R10): "not found" only when there is no package.json; one that cannot be read is an error naming it
    const pkg: { name?: unknown; version?: unknown } | null = storedJson(path.join(template, "package.json"), storedObject);
    if (pkg === null) throw conflict(`IC-Source was not found: ${template}`, [{ code: "sourceMissing" }]);
    if (pkg.name !== IC_PACKAGE) throw conflict(`IC-Source is not an Independent Character package: ${template}`, [{ code: "sourceMissing" }]);
    if (pkg.version !== deps.version) {
        throw conflict(`IC-Source is version ${String(pkg.version)} but Heaven's Door is ${deps.version}. Update the installation with deploy first.`, [{ code: "sourceVersion", params: { source: String(pkg.version), version: deps.version } }]);
    }
    for (const required of ["assets/default-character.png", "config/models.json", ".env.example", "start.cmd"]) {
        if (!existsSync(path.join(template, required))) throw conflict(`IC-Source is missing ${required}.`, [{ code: "sourceIncomplete", params: { file: required } }]);
    }
    return template;
}

/** A model-settings error of the form as the creation's error: 409 is IC-Source's config, anything else the form's value. */
function asCreationError(error: unknown): never {
    if (!(error instanceof ModelDetailsError)) throw error;
    if (error.status === 409) throw conflict(error.message, [{ code: "sourceIncomplete", params: { file: "config/models.json" } }]);
    throw new CreationError(400, error.message, [{ code: "invalidSettings", params: { message: error.message } }]);
}
/**
 * v0.8.22.20 (R10): what the form shows for IC-Source's config that could not be used. A stored file's error names its file and
 * the reason, and is shown as it is (no problem to put in its place: every such error was shown as "IC-Source has no
 * config/models.json", whichever file it was); anything else is the models.json's, as before.
 */
export function sourceProblems(error: unknown): Array<{ code: string; params: Record<string, string> }> {
    return error instanceof StoredDataError ? [] : [{ code: "sourceIncomplete", params: { file: "config/models.json" } }];
}
const sourceUnreadable = (error: unknown) => conflict(`IC-Source's config could not be read: ${error instanceof Error ? error.message : String(error)}`, sourceProblems(error));

/**
 * v0.8.10.18: the settings chosen in the form (AI model, cognition / memory, body, card options), checked against what a new
 * Character may have. v0.8.15.175: the form's model entries are read first: a local LLM without a URL in IC-Source needs the URL
 * typed there (their own errors are reported by formRequests, with the other checks of the entries).
 */
function formSettings(rawInput: unknown, deps: CreationDeps, input: CreateCharacterInput, adult: boolean): CreationSettings | undefined {
    const raw = (rawInput ?? {}) as { settings?: unknown; modelDetails?: unknown };
    if (raw.settings === undefined) return undefined;
    let typedEntries: PendingModelEntry[] = [];
    try { typedEntries = creationEntries(raw.modelDetails); } catch { typedEntries = []; }
    try { return { ...normalizeCreationSettings(raw.settings, input.sex, newCharacterOptions(deps.paths, deps.env), Boolean(input.birthDate), adult, typedEntries), ...creationValues(raw.settings) }; }
    catch (error) {
        if (error instanceof SettingsError) throw new CreationError(400, error.message, [{ code: error.code === "modelUnavailable" || error.code === "localModelUrl" ? error.code : "invalidSettings", params: error.params }]);
        throw sourceUnreadable(error);
    }
}

/**
 * The form's model requests, in the order their errors were always reported: the local image servers typed in [Detailed settings]
 * (v0.8.15.176: among the image models the new Character may start with), the card's settings, then the model entries saved
 * there (v0.8.15.80: checked whole against the template; v0.8.18.11: an entry may name a typed image server) and the Embedding
 * model chosen there (v0.8.15.137).
 */
function formRequests(rawInput: unknown, deps: CreationDeps, template: string, input: CreateCharacterInput, adult: boolean): ModelRequests {
    const raw = (rawInput ?? {}) as { modelDetails?: unknown; embedding?: unknown; imageServers?: unknown };
    let imageServers: ImageModelsChange | null = null;
    try { imageServers = creationImageServers(deps.paths, raw.imageServers); } catch (error) { asCreationError(error); }
    const settings = formSettings(rawInput, deps, input, adult);
    let modelEntries: PendingModelEntry[] = [];
    let embedding: PendingEmbedding | null = null;
    try {
        modelEntries = creationEntries(raw.modelDetails);
        if (modelEntries.length) withPendingEntries(creationBaseModels(template, imageServers), modelEntries);
        embedding = creationEmbeddingPending(deps.paths, raw.embedding);
    } catch (error) { asCreationError(error); }
    return { settings, modelEntries, embedding, imageServers };
}

/** v0.8.15.13: the documents always read, fitted to the RAG limit of the new Character's model (the chosen one, else the new-Character default). */
function fittedRagDocuments(documents: RagInput[], settings: CreationSettings | undefined, deps: CreationDeps): RagInput[] {
    if (!documents.some((document) => document.mode === "always")) return documents;
    let limitTokens: number;
    try {
        const modelOptions = newCharacterOptions(deps.paths, deps.env);
        const modelId = settings?.model ?? modelOptions.defaultModelId;
        limitTokens = modelOptions.models.find((model) => model.id === modelId)?.ragLimitTokens ?? Math.floor(0.3 * 65536);
    } catch (error) { throw sourceUnreadable(error); }
    return fitRagDocuments(documents, limitTokens);
}

/** v0.8.13.59: whose Character it will be (the one given, else the USER active in Akane Chat now); one of Akane Chat's USERs. */
async function producerOf(deps: CreationDeps, producerUserId: string | undefined): Promise<{ id: string; name: string }> {
    let chatUsers: Awaited<ReturnType<CreationDeps["chatUsers"]>>;
    try { chatUsers = await deps.chatUsers(); }
    catch { throw conflict("Akane Chat's USERs could not be read.", [{ code: "chatNotRunning" }]); }
    const producerId = producerUserId ?? chatUsers.activeUserId;
    const producerUser = chatUsers.users.find((user) => user.id === producerId);
    if (!producerUser) throw invalid(`The producer ${producerId} does not exist.`);
    return { id: producerUser.id, name: producerUser.name };
}

/** T256: the first port of the Characters' range (character-ports.ts) that no Character has, none is reserved and nothing listens on. */
async function freePort(deps: CreationDeps): Promise<number> {
    const port = await firstFreeCharacterPort(usedPorts(deps.paths), deps.isPortOpen);
    if (port === null) throw conflict("No free port for a new Character.");
    return port;
}

/** v0.8.22.22 (R10): IC-Source's .env.example through the one entry; a creation cannot go on without it (checkedTemplate saw it there). */
function envExample(template: string): string {
    const text = storedText(path.join(template, ".env.example"));
    if (text === null) throw conflict("IC-Source is missing .env.example.", [{ code: "sourceIncomplete", params: { file: ".env.example" } }]);
    return text;
}
/**
 * The new Character's .env. API keys come from IC-Source's .env, then an existing Character's .env (the user's own keys; only
 * the key values, never a whole .env); the new Character gets its own identity, port and token, and its venues' values.
 */
function newCharacterEnv(deps: CreationDeps, template: string, id: string, port: number, venueValues: VenueValues): string {
    let envText = envExample(template);
    for (const [name, value] of newCharacterApiKeys(deps.paths)) envText = upsertEnv(envText, name, value);
    envText = upsertEnv(envText, "YAORI_CHARACTER_INSTANCE_ID", id);
    envText = upsertEnv(envText, "YAORI_CHARACTER_ID", id);
    envText = upsertEnv(envText, "YAORI_CHARACTER_PORT", String(port));
    envText = upsertEnv(envText, "YAORI_CHARACTER_TOKEN", randomBytes(32).toString("hex"));
    envText = upsertEnv(envText, "AKANE_CHAT_BASE_URL", deps.chatBaseUrl());
    for (const [name, value] of Object.entries(venueValues)) if (value) envText = upsertEnv(envText, name, quotedEnvValue(value)); // v0.8.18.10
    return envText;
}

/**
 * v0.8.13.27: body / reproductive settings are a per-Character switch (the new Character's own config/features.json, which
 * Heaven's Door reads from there), only for a Character aged 18 or over whose type has a body. Without the form's settings:
 * the initial state, under the same conditions.
 */
function writeFeatures(staging: string, deps: CreationDeps, input: CreateCharacterInput, adult: boolean, settings: CreationSettings | undefined): void {
    const featuresFile = path.join(staging, "config", "features.json");
    // v0.8.22.21 (R10): the file's one shape (features-file.ts); only a file that is not there is written new (one that could
    // not be read was written over as { version: 1 })
    const features: Record<string, unknown> = storedJson(featuresFile, storedFeatures) ?? { version: 1, jurisdictionSwitch: false, jurisdictionModel: null }; // v0.8.23.18 (T130): off (v0.8.23.21: no model chosen)
    const reproductiveLifecycle = settings
        ? settings.reproductiveLifecycle === true
        : adult && input.sex !== "ai" && input.sex !== "unspecified" && reproductiveLifecycleEnabled(deps.paths);
    if (features.reproductiveLifecycle !== reproductiveLifecycle) writeFileSync(featuresFile, `${JSON.stringify({ ...features, reproductiveLifecycle }, null, 2)}\n`);
}

type NewFolder = { template: string; envText: string; input: CreateCharacterInput; port: number; adult: boolean; requests: ModelRequests; producer: { id: string; name: string }; provisionCard: Buffer | null; ragDocuments: RagInput[] };
/** The new Character's folder, written whole in `staging`: IC-Source's copy, its .env, and its requests for its first start. */
function writeNewFolder(staging: string, deps: CreationDeps, folder: NewFolder): void {
    const { template, input, port, requests } = folder;
    cpSync(template, staging, { recursive: true, filter: (source: string) => copiedFromTemplate(path.relative(template, source)) });
    writeFileSync(path.join(staging, ".env"), folder.envText, { encoding: "utf8", mode: 0o600 });
    writeFeatures(staging, deps, input, folder.adult, requests.settings);
    writeFileSync(path.join(staging, "character-local.json"), `${JSON.stringify({ schemaVersion: 1, instanceId: input.id, characterId: input.id, port }, null, 2)}\n`);
    // reproductiveLifecycle is the new Character's config/features.json (writeFeatures), not a card setting.
    const { reproductiveLifecycle: _lifecycle, ...cardSettings } = requests.settings ?? {};
    writeFileSync(path.join(staging, "character-provision.json"), `${JSON.stringify({ schemaVersion: 1, ...input, ...(requests.settings ? { settings: cardSettings } : {}), producer: folder.producer }, null, 2)}\n`);
    if (folder.provisionCard) writeFileSync(path.join(staging, PROVISION_CARD_FILE), folder.provisionCard);
    writeRagDocuments(staging, folder.ragDocuments, new Date().toISOString());
    if (requests.modelEntries.length) writeFileSync(path.join(staging, PENDING_MODEL_ENTRY_FILE), pendingEntriesText(requests.modelEntries)); // v0.8.15.80
    if (requests.embedding) writeFileSync(path.join(staging, PENDING_EMBEDDING_FILE), pendingEmbeddingText(requests.embedding)); // v0.8.15.137
    if (requests.imageServers) writeFileSync(path.join(staging, PENDING_IMAGE_MODELS_FILE), pendingImageModelsText(requests.imageServers)); // v0.8.15.176
    syncTreeSync(staging); // v0.8.13.8.4: whole on the disk before it becomes a Character (a power cut)
}

/** Akane Chat did not answer and could not be asked: whether it kept the registration is not known. */
const registrationUnknown = (error: unknown) => error instanceof CreationError && error.problems.some((problem) => problem.code === "chatUncertain");

/**
 * The folder becomes a Character: written beside its place, moved there, then registered with Akane Chat. A creation Akane
 * Chat refused leaves nothing behind. v0.8.19.202: one whose registration is not known keeps its folder (unsettled-registration.ts).
 */
async function placeAndRegister(deps: CreationDeps, folder: NewFolder): Promise<CreatedCharacter> {
    const { input, port } = folder;
    const root = deps.paths.independentCharacters;
    const directory = path.join(root, input.id);
    mkdirSync(root, { recursive: true });
    const staging = path.join(root, `.creating-${input.id}-${randomBytes(4).toString("hex")}`);
    let placed = false;
    try {
        writeNewFolder(staging, deps, folder);
        placeWrittenSync(staging, directory);
        placed = true;
        const registered = await registerReliably(deps, input.id, port);
        return { instanceId: input.id, name: input.name, port, directory, started: registered.started, ...(registered.startError ? { startError: registered.startError } : {}), ...(registered.started ? {} : { startScript: startScriptShown(path.dirname(root), directory) }) };
    } catch (error) {
        rmSync(staging, { recursive: true, force: true });
        if (placed) undoPlaced(directory, registrationUnknown(error));
        throw error;
    }
}

export async function createCharacter(rawInput: unknown, deps: CreationDeps): Promise<CreatedCharacter> {
    const request = readCreationRequest(rawInput);
    const { input } = request;
    if (busy) throw conflict("Another Character is being created.", [{ code: "busy" }]);
    busy = true;
    try {
        const { paths } = deps;
        const root = paths.independentCharacters;
        await settleUnsettled(root, (id) => deps.chatRegistration(id)); // v0.8.19.202: an earlier creation Akane Chat did not answer about
        const template = checkedTemplate(deps);
        // v0.8.10.19: the first-registration card (the loaded card or the default one, with the chosen picture and texts).
        let provisionCard: Buffer | null;
        try { provisionCard = provisionCardPng(request.card, request.image, request.texts, () => readFileSync(path.join(template, "assets", "default-character.png"))); }
        catch (error) { if (error instanceof ProvisionCardError) throw invalid(error.message, error.problems); throw error; }
        if (!input.id) input.id = newCharacterId(root, registry(paths).map((entry) => entry.instanceId));
        const directory = path.join(root, input.id);
        // v0.8.13.27: aged 18 or over in the time zone of all chats (T330).
        const adult = Boolean(input.birthDate) && isAdultOn(input.birthDate, localDateIn(new Date(), deps.timeZone ?? heavensDoorTimeZone()));
        const requests = formRequests(rawInput, deps, template, input, adult);
        const ragDocuments = fittedRagDocuments(request.ragDocuments, requests.settings, deps);
        if (registry(paths).some((entry) => entry.instanceId.toLowerCase() === input.id.toLowerCase())) throw conflict(`Character ID ${input.id} is already registered.`, [{ code: "idInUse", params: { id: input.id } }]);
        if (existsSync(directory)) throw conflict(`A folder for ${input.id} already exists: ${directory}`, [{ code: "idInUse", params: { id: input.id } }]);
        if (!(await deps.chatRunning())) throw conflict("Akane Chat is not running.", [{ code: "chatNotRunning" }]);
        const producer = await producerOf(deps, request.producerUserId);
        const port = await freePort(deps);
        const envText = newCharacterEnv(deps, template, input.id, port, request.venueValues);
        return await placeAndRegister(deps, { template, envText, input, port, adult, requests, producer, provisionCard, ragDocuments });
    } finally { busy = false; }
}

/**
 * v0.8.13.8.4: a creation cut off by a power cut or a forced end leaves its unfinished folder (.creating-<id>-...), which
 * would hold that ID for good. Gold Experience removes them when it starts (only it makes them, and nothing is being made
 * then).
 */
export function removeUnfinishedCreations(root: string): string[] {
    if (!existsSync(root)) return [];
    const removed: string[] = [];
    for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory() || !entry.name.startsWith(".creating-")) continue;
        try { rmSync(path.join(root, entry.name), { recursive: true, force: true }); removed.push(entry.name); } catch { /* tried again next start */ }
    }
    return removed;
}
