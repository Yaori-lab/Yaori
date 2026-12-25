/**
 * v0.8.19.2 (the reorganization of 2026-11-10, second stage: the API of the merged system is the smallest set, and an argument
 * tells the simple screen, the detailed screen and Heaven's Door's own apart): one pair of requests for a Character.
 *
 *   GET  /api/characters/<id>?level=simple|detailed|full     the Character's settings and card texts
 *   PUT  /api/characters/<id>?level=simple|detailed|full     { character?, card? } — saves them
 *   POST /api/characters?level=simple|full                   creates a Character (creation-routes.ts)
 *
 * `level` is required and says how much the request may do:
 *   simple    the name and the AI model, the card's texts
 *   detailed  the settings as well, but not what makes the Character another one: its type, its birth date, its body
 *   full      everything; the Character is a book (stopped, its folder held by an edit session of this program)
 *
 * The road of a request is chosen here, in one place (roadOf), and nowhere else:
 *   "character"  the Character runs: it reads and changes itself (its own management API, reached through Akane Chat,
 *                which keeps the registry and the token)
 *   "files"      the Character does not run: this program reads and writes its files. With `full` the edit session of the
 *                request holds the folder; with the other levels the folder is held for the one write.
 * A running Character is never written from outside, and `full` never changes a running one (409 `running`).
 */
export type CharacterLevel = "simple" | "detailed" | "full";
export type CharacterRoad = "character" | "files";
export const CHARACTER_LEVELS: readonly CharacterLevel[] = ["simple", "detailed", "full"];
/** A new Character is added with the simple form or with the whole one. */
export const CREATION_LEVELS: readonly CharacterLevel[] = ["simple", "full"];

export class CharacterApiError extends Error {
    readonly status: number;
    readonly code: string;
    readonly keys?: string[];
    constructor(status: number, code: string, message: string, keys?: string[]) {
        super(message);
        this.status = status; this.code = code;
        if (keys) this.keys = keys;
    }
    /** The body of the refusal as the API answers it. */
    answer(): { error: string; code: string; keys?: string[] } { return { error: this.message, code: this.code, ...(this.keys ? { keys: this.keys } : {}) }; }
}

/** The request's `level`, which must be given and must be one of `allowed`. */
export function levelOf(search: URLSearchParams, allowed: readonly CharacterLevel[] = CHARACTER_LEVELS): CharacterLevel {
    const value = search.get("level");
    if (value === null || value === "") throw new CharacterApiError(400, "level_required", `level is required (${allowed.join(", ")}).`);
    if (!(allowed as readonly string[]).includes(value)) throw new CharacterApiError(400, "level_invalid", `level must be one of ${allowed.join(", ")}.`);
    return value as CharacterLevel;
}

/** What only `full` may change: what makes the Character another one. */
// v0.8.19.227: and the card's values (its core)
export const FULL_ONLY_KEYS: readonly string[] = ["sex", "birthDate", "preCyberizationSex", "reproductive", "reproductiveLifecycle", "values"];
/** The switches of config/features.json a save may change (the settings carry them in `features`). */
const FEATURE_KEYS: readonly string[] = ["reproductiveLifecycle"];
/** What `simple` may change of the settings. */
export const SIMPLE_KEYS: readonly string[] = ["name", "model"];
/** What the Character or this program sets itself; no level changes them (the two roads refuse or ignore a change as before). */
const FIXED_KEYS: readonly string[] = ["id", "cardFile", "instanceId", "characterPort", "characterVersion", "features", "restartRequiredOnSave", "lineage", "sexChanged", "cyberization", "syntheticSince"];

function canonical(value: unknown): string {
    if (value === undefined) return "undefined";
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
    return `{${Object.keys(value as Record<string, unknown>).filter((key) => (value as Record<string, unknown>)[key] !== undefined).sort().map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(",")}}`;
}

/**
 * The keys of `input` that would change the Character and that `level` may not change. A key sent back as it was read is
 * no change (the screens send the whole settings).
 */
export function refusedKeys(level: CharacterLevel, current: Record<string, unknown>, input: Record<string, unknown>): string[] {
    if (level === "full") return [];
    // the switches of config/features.json are read where the settings have them (`features`; jurisdictionSwitch is saved apart, v0.8.23.21)
    const now = (key: string): unknown => FEATURE_KEYS.includes(key) ? (current.features as Record<string, unknown> | undefined)?.[key] : current[key];
    return Object.keys(input).filter((key) => {
        if (FIXED_KEYS.includes(key) || canonical(input[key]) === canonical(now(key))) return false;
        return level === "simple" ? !SIMPLE_KEYS.includes(key) : FULL_ONLY_KEYS.includes(key);
    }).sort();
}

/** What the simple form of a new Character may send; `settings` may name the AI model only. */
export const SIMPLE_CREATION_KEYS: readonly string[] = ["name", "birthDate", "sex", "preCyberizationSex", "description", "personality", "firstMes", "image", "card", "producerUserId", "settings"];
export function refusedCreationKeys(level: CharacterLevel, input: Record<string, unknown>): string[] {
    if (level !== "simple") return [];
    const refused = Object.keys(input).filter((key) => !SIMPLE_CREATION_KEYS.includes(key));
    const settings = input.settings;
    if (settings !== undefined && (settings === null || typeof settings !== "object" || Array.isArray(settings))) refused.push("settings");
    else if (settings) for (const key of Object.keys(settings as Record<string, unknown>)) if (key !== "model") refused.push(`settings.${key}`);
    return refused.sort();
}
/** The refusal of a creation request that sends more than its level may, or null. */
export function creationRefusal(level: CharacterLevel, input: Record<string, unknown>): CharacterApiError | null {
    const keys = refusedCreationKeys(level, input);
    return keys.length ? new CharacterApiError(403, "level_forbidden", `level=${level} may not send: ${keys.join(", ")}.`, keys) : null;
}

export type CharacterState = {
    /** The Character's process runs or is being started. */
    running: boolean;
    /** An edit session of this program holds its folder (it is a book being read or edited). */
    editing: boolean;
    /** The request carries that edit session. */
    session: boolean;
};

/** The one place a request's road is chosen. */
export function roadOf(level: CharacterLevel, method: "GET" | "PUT", state: CharacterState): CharacterRoad {
    if (level === "full") {
        if (method === "GET") return "files";
        if (state.running) throw new CharacterApiError(409, "running", "The Character is running. Turn it into a book first.");
        if (!state.session) throw new CharacterApiError(400, "edit_session_required", "X-Heavens-Door-Edit-Session is required.");
        return "files";
    }
    if (state.running) return "character";
    if (method === "PUT" && state.editing && !state.session) throw new CharacterApiError(409, "being_edited", "The Character is being edited in Heaven's Door.");
    return "files";
}

/**
 * v0.8.19.3 (the reorganization, second stage: one editor): the requests beside the settings and the card — the picture,
 * the AI model's [Detailed settings] (its entry, Embedding model, image servers and image model), [Social networks and boards], the card's
 * size — take their road here too. The level comes with the request (the header X-Heavens-Door-Level, since the shared
 * screens add `/check` or `?model=` to the address they are given); without one it is Heaven's Door's own editor (full).
 *
 * Each route says the lowest level that may use it, and the subpath of the running Character's management API (through
 * Akane Chat) that does the same, or null when there is none: then it is answered here whether the Character runs or not
 * (a custom AI model goes to IC-Source and to every Character as a request; a check or the list of AI models writes nothing).
 */
export const LEVEL_HEADER = "x-heavens-door-level";
export type SideRoute = { min: CharacterLevel; character: string | null };
export const SIDE_ROUTES: Readonly<Record<string, SideRoute>> = {
    "image": { min: "simple", character: "character/image" },
    "card-budget": { min: "simple", character: "card-budget" },
    "venues": { min: "simple", character: "venues" },
    "venues/kind": { min: "simple", character: "venues/<kind>" },
    "venues/kind/connect": { min: "simple", character: "venues/<kind>/connect" },
    "venues/kind/check": { min: "simple", character: "venues/<kind>/check" },
    "model-details": { min: "detailed", character: "model-details" },
    "embedding": { min: "detailed", character: "embedding" },
    "image-models": { min: "detailed", character: "image-models" },
    "image-model": { min: "detailed", character: "image-model" },
    "image-model/test": { min: "detailed", character: "image-model/test" },
    "custom-models": { min: "detailed", character: null },
    // v0.8.23.21 (T130): jurisdictionSwitch and its model (features.json, read by the Character at its start): written here also while it runs; not by simple, as before
    "jurisdiction": { min: "detailed", character: null },
    "embedding/check": { min: "detailed", character: null },
    "image-models/check": { min: "detailed", character: null },
    // v0.8.19.216: the RAG documents are files of the Character's folder, which it reads at each reply: written here also while it runs
    "rag": { min: "detailed", character: null },
    // T132: the personas of the card (read by the Character at its start): written into a book only (full, under its edit session)
    "personas": { min: "full", character: null },
};
const RANK: Record<CharacterLevel, number> = { simple: 0, detailed: 1, full: 2 };

/** The level of a request beside the settings: the header, or full (Heaven's Door's own editor) when it has none. */
export function sideLevelOf(header: string | string[] | undefined): CharacterLevel {
    const value = Array.isArray(header) ? header[0] : header;
    if (value === undefined || value === "") return "full";
    if (!(CHARACTER_LEVELS as readonly string[]).includes(value)) throw new CharacterApiError(400, "level_invalid", `level must be one of ${CHARACTER_LEVELS.join(", ")}.`);
    return value as CharacterLevel;
}

/**
 * The road of a request beside the settings (`write`: it changes something). Refused below the route's level; a running
 * Character is asked itself when it has the same request, otherwise the request is answered here (roadOf decides the rest:
 * full writes only a book under its edit session, the other levels never write a folder another screen holds).
 */
export function sideRoadOf(route: SideRoute, name: string, level: CharacterLevel, write: boolean, state: CharacterState): CharacterRoad {
    if (RANK[level] < RANK[route.min]) throw new CharacterApiError(403, "level_forbidden", `level=${level} may not use ${name} (${route.min} or more).`, [name]);
    const road = roadOf(level, write ? "PUT" : "GET", state);
    return road === "character" && route.character === null ? "files" : road;
}

export type CardTexts = { description: string; personality?: string; firstMes?: string; [key: string]: unknown };
/** The card's fields a Character that does not run takes (CARD_FILE_KEYS, checked by cardOf and saveToFiles). */
export type CardFileTexts = { description: string; personality?: string; firstMes?: string; scenario?: string; nickname?: string; alternateGreetings?: string[]; groupOnlyGreetings?: string[] };
export type ManageAnswer = { status: number; payload: Record<string, unknown> };
export type CharacterApiDeps = {
    /** The Character's two names; an unknown Character is an error. */
    target(characterId: string): { characterId: string; instanceId: string };
    state(characterId: string, sessionId: string): Promise<CharacterState>;
    readSettings(characterId: string): Record<string, unknown>;
    readCard(characterId: string): Record<string, unknown>;
    writeSettings(characterId: string, input: Record<string, unknown>): Record<string, unknown>;
    writeCard(characterId: string, texts: CardFileTexts, expectedCardFile?: string): Record<string, unknown>;
    /** Holds the Character's folder for `work` (one write without an edit session of the request). */
    hold<T>(characterId: string, work: () => T): T;
    /** One request to the running Character's own management API (through Akane Chat). */
    manage(instanceId: string, method: "GET" | "PUT", subpath: "character" | "character/description", body?: unknown): Promise<ManageAnswer>;
};

export type CharacterDocument = {
    level: CharacterLevel; road: CharacterRoad; characterId: string; instanceId: string;
    character: Record<string, unknown>; card: Record<string, unknown>;
};

function manageFailure(answer: ManageAnswer): CharacterApiError {
    const error = answer.payload.error;
    const detail = error && typeof error === "object" ? error as { code?: unknown; message?: unknown } : { message: error };
    return new CharacterApiError(answer.status, typeof detail.code === "string" ? detail.code : "character_refused", typeof detail.message === "string" && detail.message ? detail.message : `The Character answered HTTP ${answer.status}.`);
}

/** GET /api/characters/<id>?level= */
export async function readCharacter(characterId: string, level: CharacterLevel, sessionId: string, deps: CharacterApiDeps): Promise<CharacterDocument> {
    const target = deps.target(characterId);
    const road = roadOf(level, "GET", await deps.state(target.characterId, sessionId));
    if (road === "files") return { level, road, ...target, character: deps.readSettings(target.characterId), card: deps.readCard(target.characterId) };
    const answer = await deps.manage(target.instanceId, "GET", "character");
    if (answer.status >= 400) throw manageFailure(answer);
    const { character, card, ...rest } = answer.payload;
    return { level, road, ...target, character: (character ?? {}) as Record<string, unknown>, card: (card ?? {}) as Record<string, unknown>, ...rest };
}

// T280: and the scenario, nickname and greetings (card-fields.ts)
const CARD_FILE_KEYS = ["description", "personality", "firstMes", "scenario", "nickname", "alternateGreetings", "groupOnlyGreetings"] as const;
/** T280: the card's fields that are lists of texts (the others are texts). */
const CARD_LIST_KEYS: readonly string[] = ["alternateGreetings", "groupOnlyGreetings"];

function cardOf(value: unknown): { texts: CardTexts; expectedCardFile?: string } | undefined {
    if (value === undefined) return undefined;
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new CharacterApiError(400, "card_invalid", "card must be an object.");
    const { expectedCardFile, ...texts } = value as Record<string, unknown>;
    if (typeof texts.description !== "string") throw new CharacterApiError(400, "description_required", "card.description is required.");
    for (const [key, text] of Object.entries(texts)) {
        if (CARD_LIST_KEYS.includes(key) ? !Array.isArray(text) || text.some((item) => typeof item !== "string") : typeof text !== "string") {
            throw new CharacterApiError(400, "card_invalid", `card.${key} must be ${CARD_LIST_KEYS.includes(key) ? "a list of texts" : "a string"}.`);
        }
    }
    return { texts: texts as CardTexts, ...(typeof expectedCardFile === "string" ? { expectedCardFile } : {}) };
}

/**
 * PUT /api/characters/<id>?level= — `character` (the settings, whole or in part) and / or `card` (its texts, with
 * `expectedCardFile`). The level is checked against what the Character has now, on the road the request takes.
 */
export async function saveCharacter(characterId: string, level: CharacterLevel, sessionId: string, body: Record<string, unknown>, deps: CharacterApiDeps): Promise<CharacterDocument & { restartRequired: boolean }> {
    const target = deps.target(characterId);
    const settings = body.character;
    if (settings !== undefined && (!settings || typeof settings !== "object" || Array.isArray(settings))) throw new CharacterApiError(400, "character_invalid", "character must be an object.");
    const card = cardOf(body.card);
    if (settings === undefined && !card) throw new CharacterApiError(400, "nothing_to_save", "character or card is required.");
    const input = settings as Record<string, unknown> | undefined;
    const state = await deps.state(target.characterId, sessionId);
    const road = roadOf(level, "PUT", state);
    const refuse = (current: Record<string, unknown>): void => {
        const keys = input ? refusedKeys(level, current, input) : [];
        if (keys.length) throw new CharacterApiError(403, "level_forbidden", `level=${level} may not change: ${keys.join(", ")}.`, keys);
    };
    const save: SaveRequest = { level, road, target, input, card, refuse };
    return road === "files" ? saveToFiles(save, Boolean(state.session), deps) : saveToRunningCharacter(save, deps);
}

/** What saveCharacter has checked of a PUT: the level, the road, the Character, the settings and card to save, and the level's check. */
interface SaveRequest {
    level: CharacterLevel;
    road: CharacterRoad;
    target: ReturnType<CharacterApiDeps["target"]>;
    input: Record<string, unknown> | undefined;
    card: ReturnType<typeof cardOf>;
    refuse: (current: Record<string, unknown>) => void;
}

/** The road of a Character that does not run: its settings and card files, written under its edit session's hold. */
function saveToFiles(save: SaveRequest, inSession: boolean, deps: CharacterApiDeps): CharacterDocument & { restartRequired: boolean } {
    const { level, road, target, input, card, refuse } = save;
    const cardKeys = card ? Object.keys(card.texts).filter((key) => !(CARD_FILE_KEYS as readonly string[]).includes(key)) : [];
    if (cardKeys.length) throw new CharacterApiError(400, "card_key_unsupported", `A Character that does not run takes ${CARD_FILE_KEYS.join(", ")} only (not ${cardKeys.join(", ")}).`, cardKeys);
    const write = (): void => {
        refuse(deps.readSettings(target.characterId));
        if (input) deps.writeSettings(target.characterId, input);
        if (card) deps.writeCard(target.characterId, card.texts as CardFileTexts, card.expectedCardFile);
    };
    // The edit session of the request holds the folder already; without one it is held for this write.
    if (inSession) write(); else deps.hold(target.characterId, write);
    return { level, road, ...target, character: deps.readSettings(target.characterId), card: deps.readCard(target.characterId), restartRequired: true };
}

/** The road of a running Character: its management interface takes the settings and the card. */
async function saveToRunningCharacter(save: SaveRequest, deps: CharacterApiDeps): Promise<CharacterDocument & { restartRequired: boolean }> {
    const { level, road, target, input, card, refuse } = save;
    const now = await deps.manage(target.instanceId, "GET", "character");
    if (now.status >= 400) throw manageFailure(now);
    const current = (now.payload.character ?? {}) as Record<string, unknown>;
    refuse(current);
    let character = current, savedCard = (now.payload.card ?? {}) as Record<string, unknown>;
    if (input) {
        // The Character takes its whole settings; what the request does not name stays as it is. Not the lineage (never
        // edited), and not an image model the request does not name (v0.8.17.4: the value read here would undo a choice made
        // in the AI model's Details since).
        const { lineage: _lineage, ...whole } = { ...current, ...input } as Record<string, unknown>;
        if (!("imageModel" in input)) delete whole.imageModel;
        const answer = await deps.manage(target.instanceId, "PUT", "character", whole);
        if (answer.status >= 400) throw manageFailure(answer);
        character = (answer.payload.character ?? current) as Record<string, unknown>;
    }
    if (card) {
        const answer = await deps.manage(target.instanceId, "PUT", "character/description", { ...card.texts, ...(card.expectedCardFile ? { expectedCardFile: card.expectedCardFile } : {}) });
        if (answer.status >= 400) throw manageFailure(answer);
        savedCard = (answer.payload.card ?? savedCard) as Record<string, unknown>;
    }
    return { level, road, ...target, character, card: savedCard, restartRequired: false };
}
