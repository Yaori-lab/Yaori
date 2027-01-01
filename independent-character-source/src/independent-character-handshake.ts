import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { CHARACTERS, getCharacterApiKey, type CharacterDefinition } from "./character.ts";
import { getCharacterCardPathForAdmin, getIndependentCharacterInterfaceConfig, getModelConfig, type IndependentCharacterInterfaceConfig, type ModelConfig } from "./config.ts";
import { YAORI_INDEPENDENT_CHARACTER_PROTOCOL } from "./independent-character-protocol.ts";
import { ConfiguredFallbackModel } from "./model-router.ts"; // T347
import { stripPngMetadata } from "./character-card.ts";
import { ATTACHMENT_REF_ERROR_CODES, type AttachmentRefErrorCode } from "./attachment-ref.ts";
import { listedCodeOf, refusal } from "./interface-error-code.ts";

export { YAORI_INDEPENDENT_CHARACTER_PROTOCOL };
export type CharacterLifecycleState = "starting" | "ready" | "degraded" | "shutting_down";

export type IndependentCharacterHandshakeConfig = {
    protocol: typeof YAORI_INDEPENDENT_CHARACTER_PROTOCOL;
    instanceId: string;
    characterId: string;
    token: string;
    tokenEnv: string;
};

export type IndependentCharacterHandshakeResolution =
    | { ok: true; config: IndependentCharacterHandshakeConfig }
    | { ok: false; reason: string };

const INSTANCE_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/u;
const MIN_TOKEN_BYTES = 32;

let lifecycleState: CharacterLifecycleState = "starting";

/**
 * v0.8.15.19 (B27/B29): a Character always runs with Akane Chat. Its .env names its instance ID, its Character ID and
 * its token (Gold Experience, the fork and the restore write all three); nothing is inferred from the cards in
 * data/characters. A missing or invalid value is a startup error that names it.
 */
export function resolveIndependentCharacterHandshakeConfig(
    environment: NodeJS.ProcessEnv = process.env,
    characterIds: readonly string[] = Object.keys(CHARACTERS),
    interfaceConfig: IndependentCharacterInterfaceConfig = getIndependentCharacterInterfaceConfig(),
): IndependentCharacterHandshakeResolution {
    // config/settings.json independentCharacterInterface is validated strictly at configuration load.
    const { instanceIdEnv, characterIdEnv, tokenEnv } = interfaceConfig;
    const instanceId = environment[instanceIdEnv]?.trim() ?? "";
    const characterId = environment[characterIdEnv]?.trim() ?? "";
    const token = environment[tokenEnv] ?? "";

    const identityProblem = handshakeIdentityProblem(interfaceConfig, instanceId, characterId, characterIds);
    if (identityProblem) {
        return { ok: false, reason: identityProblem };
    }
    if (Buffer.byteLength(token, "utf8") < MIN_TOKEN_BYTES) {
        return { ok: false, reason: `${tokenEnv} must contain at least 32 bytes of secret token material.` };
    }
    return {
        ok: true,
        config: {
            protocol: YAORI_INDEPENDENT_CHARACTER_PROTOCOL,
            instanceId,
            characterId,
            token,
            tokenEnv,
        },
    };
}

/** What is wrong with the .env's instance ID and Character ID (null when both are set, well-formed and configured here). */
function handshakeIdentityProblem(
    interfaceConfig: IndependentCharacterInterfaceConfig,
    instanceId: string,
    characterId: string,
    characterIds: readonly string[],
): string | null {
    const { instanceIdEnv, characterIdEnv } = interfaceConfig;
    if (!instanceId) {
        return `${instanceIdEnv} is not set in the Character's .env.`;
    }
    if (!characterId) {
        return `${characterIdEnv} is not set in the Character's .env.`;
    }
    if (!INSTANCE_ID_PATTERN.test(instanceId)) {
        return `${instanceIdEnv} must match [A-Za-z0-9_-]{1,80}.`;
    }
    if (!INSTANCE_ID_PATTERN.test(characterId)) {
        return `${characterIdEnv} must match [A-Za-z0-9_-]{1,80}.`;
    }
    if (!characterIds.includes(characterId)) {
        return `Character ${characterId} is not configured in this Character folder.`;
    }
    return null;
}

export function setCharacterLifecycleState(state: CharacterLifecycleState): void {
    lifecycleState = state;
}

function secureTokenEqual(expected: string, actual: string): boolean {
    const expectedBytes = Buffer.from(expected, "utf8");
    const actualBytes = Buffer.from(actual, "utf8");
    if (expectedBytes.length !== actualBytes.length) return false;
    return timingSafeEqual(expectedBytes, actualBytes);
}

/**
 * T336: the codes of the errors this Character answers Akane Chat with (its interface: the handshake, the inbox and the
 * outbox; the management API is another interface, whose codes are ManagementError's own). This list is the only one: an error body takes a code of it, and a code that is not here does not compile.
 * The attachment reference's codes are its own file's (the same file in Akane Chat).
 */
const OWN_INTERFACE_ERROR_CODES = [
    "independent_character_interface_not_configured", "unsupported_protocol", "authentication_required", "invalid_token", "method_not_allowed",
    "independent_character_not_found", "avatar_unavailable", "independent_character_not_ready", "malformed_request", "invalid_content_type",
    "unsupported_event_type", "invalid_chat_id", "cyberization_not_ready", "turn_nudge_not_ready", "chat_not_synced", "instance_id_mismatch",
    "invalid_payload", "invalid_event_id", "invalid_event_type", "invalid_occurred_at", "shutting_down", "invalid_sequence",
    "invalid_invitation", "invitations_not_ready", "invalid_request", "internal_error",
] as const;
export type CharacterInterfaceErrorCode = (typeof OWN_INTERFACE_ERROR_CODES)[number] | AttachmentRefErrorCode;
const INTERFACE_ERROR_CODES: ReadonlySet<string> = new Set([...OWN_INTERFACE_ERROR_CODES, ...ATTACHMENT_REF_ERROR_CODES]);

/** The body of a failed request. The code is one of the list; the management API, another interface whose codes are ManagementError's own, names its type (`<string>`). */
export function independentCharacterErrorBody<Code extends string = CharacterInterfaceErrorCode>(code: NoInfer<Code>, message: string, retryable: boolean) {
    return { error: { code, message, retryable } };
}
/** A refusal of a request of the Character's interface, with a code of the list. */
export const characterInterfaceError = (message: string, at: { status: number; code: CharacterInterfaceErrorCode; retryable?: boolean }): Error => refusal<CharacterInterfaceErrorCode>(message, at);
/** The code of the body that answers a failed request: the error's own when it is of the list; "internal_error" for another code, "malformed_request" for none. */
export const characterInterfaceCodeOf = (error: unknown): CharacterInterfaceErrorCode => listedCodeOf<CharacterInterfaceErrorCode>(error, INTERFACE_ERROR_CODES);

/**
 * The body of a request to the Character, whatever its size (v0.8.23.3, T102; CLAUDE.md "no limit on sizes"): the one reader of
 * the Character's server (its JSON API), its management API and its interface with Akane Chat (R13). Until v0.8.23.3 they were
 * refused past 1 MiB (the server), 512 KiB (the management's JSON) and 16 KiB (the outbox's ACK); T87 had let a message, a card's
 * texts and a picture through whole.
 */
export async function readRequestBody(req: IncomingMessage): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    return Buffer.concat(chunks);
}

/**
 * The JSON body of a request between Akane Chat and the Character (the inbox, the outbox's ACK): Content-Type application/json.
 * v0.8.22.108 (T87, R13): the one reader (the inbox's and the ACK's were two copies).
 */
export async function readIndependentCharacterJson(req: IncomingMessage): Promise<unknown> {
    const contentType = req.headers["content-type"];
    if (typeof contentType !== "string" || !contentType.toLowerCase().startsWith("application/json")) {
        throw characterInterfaceError("Content-Type must be application/json.", { status: 400, code: "invalid_content_type" });
    }
    const body = await readRequestBody(req);
    try {
        return JSON.parse(body.toString("utf8"));
    } catch {
        throw characterInterfaceError("Invalid JSON body.", { status: 400, code: "malformed_request" });
    }
}

export function independentCharacterJson(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
    });
    res.end(JSON.stringify(body));
}

/**
 * v0.8.15.19 (B29): the diagnostic routes that write (POST /api/semantic-knowledge/*, POST /api/long-memory/search) need
 * this Character's bearer token, like /api/independent-character/v1/manage/*. The older local admin routes and the
 * "no token: everything allowed" case are gone (a Character without its token does not start).
 */
export function bearerTokenAccepted(req: IncomingMessage, resolution: IndependentCharacterHandshakeResolution = resolveIndependentCharacterHandshakeConfig()): boolean {
    if (!resolution.ok) return false;
    const authorization = req.headers.authorization;
    return typeof authorization === "string" && authorization.startsWith("Bearer ")
        && secureTokenEqual(resolution.config.token, authorization.slice("Bearer ".length));
}

export function authenticateIndependentCharacterRequest(req: IncomingMessage, res: ServerResponse, resolution: IndependentCharacterHandshakeResolution): IndependentCharacterHandshakeConfig | null {
    if (!resolution.ok) {
        independentCharacterJson(res, 503, independentCharacterErrorBody("independent_character_interface_not_configured", resolution.reason, false));
        return null;
    }
    const protocol = req.headers["x-yaori-protocol"];
    if (protocol !== YAORI_INDEPENDENT_CHARACTER_PROTOCOL) {
        independentCharacterJson(res, 426, independentCharacterErrorBody("unsupported_protocol", `Expected X-Yaori-Protocol: ${YAORI_INDEPENDENT_CHARACTER_PROTOCOL}`, false));
        return null;
    }
    const authorization = req.headers.authorization;
    if (typeof authorization !== "string" || !authorization.startsWith("Bearer ")) {
        independentCharacterJson(res, 401, independentCharacterErrorBody("authentication_required", "An Independent Character bearer token is required.", false));
        return null;
    }
    const supplied = authorization.slice("Bearer ".length);
    if (!secureTokenEqual(resolution.config.token, supplied)) {
        independentCharacterJson(res, 401, independentCharacterErrorBody("invalid_token", "Independent Character bearer token is invalid.", false));
        return null;
    }
    return resolution.config;
}

export function independentCharacterPublicAvatar(characterId: string): { revision: string; bytes: Buffer } {
    const { filePath } = getCharacterCardPathForAdmin(characterId);
    const stat = statSync(filePath);
    return keptAvatar(`${filePath}|${stat.size}|${stat.mtimeMs}|${stat.ctimeMs}`, () => readAvatar(filePath));
}
/**
 * v0.8.19.203: the public picture of the card file as it is now, made once for as long as the file stays the same (its size and
 * times). Akane Chat asks for the Character's info every 3 seconds, and each answer read the card, took its metadata out and hashed
 * it again, though the card changes only when it is edited.
 */
let avatarKept: { key: string; avatar: { revision: string; bytes: Buffer } } | null = null;
function keptAvatar(key: string, read: () => { revision: string; bytes: Buffer }): { revision: string; bytes: Buffer } {
    if (avatarKept?.key !== key) avatarKept = { key, avatar: read() };
    return avatarKept.avatar;
}
function readAvatar(filePath: string): { revision: string; bytes: Buffer } {
    const bytes = stripPngMetadata(readFileSync(filePath));
    return { revision: `sha256:${createHash("sha256").update(bytes).digest("hex")}`, bytes };
}

/**
 * The Character's current conversation model (Akane Chat shows it in the chat header, and asks by its `id` which model is in use).
 * Read live from the Character and models.json, so it follows a settings save or a models.json change.
 * T347: when the API key has no free use of that model, the model that answers in its place is said beside it, as `answeredBy`.
 */
export function independentCharacterModelInfo(character: { model: { id: string }; answersInstead?: ModelConfig | null }): ShownModel & { answeredBy?: ShownModel } {
    return { ...shownModelInfo(character.model.id), ...(character.answersInstead ? { answeredBy: shownModelInfo(character.answersInstead.id) } : {}) };
}
type ShownModel = { id: string; label: string; reasoningEffort?: string };
/** A model's ID, name and thinking effort, as models.json has them now. */
function shownModelInfo(id: string): ShownModel {
    const config = getModelConfig(id);
    // Reasoning switched off in models.json means no Thinking, even if an effort value is kept there.
    const effort = config?.reasoning?.enabled === false ? undefined : config?.reasoning?.effort;
    return { id, label: config?.label ?? id, ...(effort ? { reasoningEffort: effort } : {}) };
}
/** T347: the model that answers in place of the Character's (model-router.ts answersInstead); null: its own does. */
function answersInstead(character: CharacterDefinition): ModelConfig | null {
    if (!(character.model instanceof ConfiguredFallbackModel)) return null;
    return character.model.answersInstead((provider, configuredEnvName) => getCharacterApiKey(character, provider, configuredEnvName));
}

/**
 * v0.8.11.3: display settings from the Character's own card, reported read-only so Akane Chat can follow them.
 * activeContextHover: may Akane Chat show the Active Context hover on this Character's avatar (off unless the card says so).
 * v0.8.15.16: never for an AI, which has neither Active Context (Active Context) nor Acquired Identity.
 */
export function independentCharacterDisplaySettings(config: { sex?: string; activeContextHover?: boolean; cognition?: { showInnerTalk?: boolean } }): { activeContextHover: boolean; showInnerTalk: boolean } {
    return { activeContextHover: config.activeContextHover === true && config.sex !== "ai", showInnerTalk: innerTalkShown(config) };
}
/** v0.8.19.122: may Akane Chat show the inner talk (and the model's reasoning) under this Character's replies (off unless its cognition says so). */
function innerTalkShown(config: { cognition?: { showInnerTalk?: boolean } }): boolean { return config.cognition?.showInnerTalk === true; }

/**
 * The Character's own birth date (its card's akane config), reported in /info so Akane Chat can give every participant of a
 * chat a birth date the same way (the age safeguards of the other Characters use it). Omitted when not a YYYY-MM-DD date.
 */
export function independentCharacterBirthDate(birthDate: unknown): { birthDate?: string } {
    return typeof birthDate === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(birthDate) ? { birthDate } : {};
}

/** What /info says of the Character's server beyond its card: its connection to Akane Chat, what it is doing now (T301: presence.ts); each only when given. */
type ReportedExternalState = { chatConnection?: unknown; presence?: string; venues?: string[] };
function reportedExternalState(externalState: ReportedExternalState | undefined): ReportedExternalState {
    return externalState === undefined ? {} : Object.fromEntries(Object.entries(externalState).filter(([, value]) => value !== undefined));
}

export async function handleIndependentCharacterHandshakeRequest(
    req: IncomingMessage,
    res: ServerResponse,
    characterVersion: string,
    externalState?: ReportedExternalState,
): Promise<boolean> {
    const pathname = (req.url ?? "").split("?", 1)[0] ?? "";
    if (pathname !== "/api/independent-character/v1/info" && pathname !== "/api/independent-character/v1/avatar") return false;

    if (req.method !== "GET") {
        independentCharacterJson(res, 405, independentCharacterErrorBody("method_not_allowed", "Only GET is allowed for this endpoint.", false));
        return true;
    }

    const resolution = resolveIndependentCharacterHandshakeConfig();
    const config = authenticateIndependentCharacterRequest(req, res, resolution);
    if (!config) return true;
    const character = CHARACTERS[config.characterId];
    if (!character) {
        independentCharacterJson(res, 404, independentCharacterErrorBody("independent_character_not_found", "Configured Independent Character was not found.", false));
        return true;
    }

    let avatar: ReturnType<typeof independentCharacterPublicAvatar>;
    try {
        avatar = independentCharacterPublicAvatar(config.characterId);
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        independentCharacterJson(res, 503, independentCharacterErrorBody("avatar_unavailable", message, true));
        return true;
    }

    if (pathname === "/api/independent-character/v1/info") {
        independentCharacterJson(res, 200, {
            protocol: YAORI_INDEPENDENT_CHARACTER_PROTOCOL,
            characterVersion,
            instanceId: config.instanceId,
            state: lifecycleState,
            ...reportedExternalState(externalState),
            character: {
                id: character.id,
                name: character.name,
                avatarRevision: avatar.revision,
                model: independentCharacterModelInfo({ model: character.model, answersInstead: answersInstead(character) }),
                ...independentCharacterBirthDate(character.birthDate),
                ...independentCharacterDisplaySettings(character.config),
                // v0.8.13.59: the USER it belongs to for now (its producer), from its own profile (its card). Akane
                // Chat keeps what it declares as registration information.
                ...independentCharacterProducer(character.config.producer),
            },
            capabilities: ["chat.observe", "speech.intent", "speech.generate", "attachment.fetch", "schedule.observe", "schedule.request", "avatar.publish"],
        });
        return true;
    }

    res.writeHead(200, {
        "content-type": "image/png",
        "content-length": String(avatar.bytes.length),
        etag: `"${avatar.revision}"`,
        "cache-control": "private, no-cache",
        "x-content-type-options": "nosniff",
    });
    res.end(avatar.bytes);
    return true;
}

export function independentCharacterHandshakeStartupSummary(): string {
    const resolution = resolveIndependentCharacterHandshakeConfig();
    if (!resolution.ok) return `[IndependentCharacterIF] protocol=${YAORI_INDEPENDENT_CHARACTER_PROTOCOL} / phase=1-handshake / unavailable=${resolution.reason}`;
    return `[IndependentCharacterIF] protocol=${YAORI_INDEPENDENT_CHARACTER_PROTOCOL} / phase=1-handshake / instanceId=${resolution.config.instanceId} / characterId=${resolution.config.characterId} / tokenEnv=${resolution.config.tokenEnv}`;
}

/** v0.8.13.59: the producer in the Character's own profile (v0.8.15.134; before "owner"), declared as its ID only. */
export function independentCharacterProducer(producer: { id: string } | undefined): { producer?: { id: string } } {
    return producer ? { producer: { id: producer.id } } : {};
}
