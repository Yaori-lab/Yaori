import { assertKnownFields } from "./stored-file.ts"; // v0.8.22.72: the one check of a stored object's fields
import { CLOCK, hasLivingBrain } from "./sleep-hours.js"; // T300: who sleeps, and the one rule of a wall-clock time
/** One pure resolver for all cognition consumers. No I/O and no second category field. */
export type CognitionOverrides = {
    activeChunks?: number;
    /** Automatic research requires activation strictly above this per-character threshold. */
    researchThreshold?: number;
    /** v0.8.11.4: minimum minutes between the model calls of scheduled research (absent = 30). Not used for AI. */
    researchIntervalMinutes?: number;
    /** Scheduled research only; manual topic/Claim requests keep their existing contract. v0.8.15.9: absent = OFF. */
    researchEnabled?: boolean;
    researchStartTime?: string;
    researchEndTime?: string;
    liveMessages?: number;
    episodicMemory?: boolean;
    longTermMemory?: boolean;
    jsonlDirectAccess?: boolean;
    /**
     * v0.8.15.18 (for fewer API calls): Research results (Semantic Knowledge) is used in conversation.
     * OFF: no recall and no Embedding-model call for it; what was learned is kept. Absent = ON. Not for an AI.
     */
    semanticKnowledge?: boolean;
    /**
     * v0.8.15.18: Acquired Identity (Acquired Identity) is formed (in Long-term Memory's call) and used.
     * OFF: not formed and not put in prompts; what was formed is kept. Absent = ON. Not for an AI.
     */
    acquiredIdentity?: boolean;
    /**
     * v0.8.15.168: in a group chat too, the speaking model answers directly and decides itself
     * whether to speak (as in a 1:1 chat since v0.8.13.60), instead of Speech Intent deciding first on the Aux model:
     * one call per utterance. Absent = OFF (Speech Intent decides in groups, as before). Every type, an AI included.
     */
    groupDirectReply?: boolean;
    /**
     * v0.8.19.115 (a deliberative path; the AI models it consults chosen per Character): the AI models (models.json
     * ids) the Character talks a reply over with in its own mind (deliberation.ts). Absent or empty: it never deliberates (T49: unless makeOwnVoices).
     * Every type, an AI included. Whether a model exists is checked where the card is saved and where it is used.
     * v0.8.19.132 (each with a way of thinking): an entry is the model's id (it thinks flat, as before) or
     * { model, pattern } with one of THINKING_PATTERNS; the same model may come more than once with other patterns.
     */
    consultModels?: ConsultEntry[];
    /**
     * T49 (in Heaven's Door's Inner meeting, per Character; off by default): the Character makes and drops voices of its own inner
     * meeting itself (deliberation.ts newVoiceLines, ownVoiceLines), and with none yet it may think a reply over alone so as to make its
     * first one. Absent = OFF: only the voices the user set; with them it deliberates as before. Every type, an AI included.
     */
    makeOwnVoices?: boolean;
    /**
     * v0.8.19.122 (per Character, in Heaven's Door's [Read and write memories] under Cognition / Memory; off by default): the inner talk of
     * a deliberated reply, and the reasoning its AI model's API gives back (for a model whose API returns it), are shown folded
     * under the reply in Akane Chat. Only the user reads it; another Character never does.
     */
    showInnerTalk?: boolean;
    /**
     * v0.8.19.229 (stage 2 of the redesign: R3A): how much the Character looks for evidence against what it finds, 0-1.
     * Each question it opens looks for it with this chance (0.7: seven questions in ten): before closing it as answered,
     * it writes what would change its mind and searches for that. Absent = 0.5; an AI and a Synthetic 1.
     */
    counterEvidenceSeeking?: number;
    /**
     * v0.8.19.229 (R4A): how wide the Character's curiosity is, 0-1. Each research time, with this chance, it is also
     * offered to take up something outside its interests or from a neighbouring field. Absent = 0.5.
     */
    curiosityBreadth?: number;
    /**
     * v0.8.19.231 (stage 3b of the redesign: 6A, 7B): how much harder the Character finds it to recall a memory that goes
     * against how it sees itself, against its values or against what it believes, or that is painful or embarrassing, each 0-1.
     * Each memory gets its own degree of each (0-1) at 3:00; it is recalled less readily by 1 − Π(1 − setting × degree).
     * Absent = 0.5; a Synthetic 0. The Character is not told; Heaven's Door shows the degrees.
     */
    recallAvoidSelfImage?: number;
    recallAvoidValues?: number;
    recallAvoidBeliefs?: number;
    recallAvoidPain?: number;
    recallAvoidShame?: number;
    /**
     * v0.8.19.233 (stage 4a of the redesign: 5A): how far the Character's associations go when it tries to remember, 0-1: along its
     * map of concepts 3 + 2 × this steps (0: 3, 0.5: 4, 1: 5); otherwise 2. Absent = 0.5.
     */
    associationDepth?: number;
    /**
     * T210 (in Heaven's Door's Cognition / Memory, under the Web search switch): how many times the Character may search the Web in
     * one utterance, an integer from 1 to 20 (MIN_WEB_SEARCH_LIMIT, MAX_WEB_SEARCH_LIMIT). Absent = 4 (DEFAULT_WEB_SEARCH_LIMIT). Taken only by a model whose searches Yaori can
     * bound (webSearchLimitOffer); every type, an AI included.
     */
    webSearchLimit?: number;
    /** T300: when a Human or Prosthetic Character goes to bed and wakes up ("HH:MM", both or neither; absent: its age's default). */
    sleepBedTime?: string;
    sleepWakeTime?: string;
};
export type CognitionSource = { sex?: string; cognition?: CognitionOverrides; webSearch?: boolean };
export const DEFAULT_RESEARCH_THRESHOLD = 0.5;
export const DEFAULT_RESEARCH_START_TIME = "08:00";
export const DEFAULT_RESEARCH_END_TIME = "21:00";
export const DEFAULT_RESEARCH_INTERVAL_MINUTES = 30;
export const MIN_RESEARCH_INTERVAL_MINUTES = 1;
export const MAX_RESEARCH_INTERVAL_MINUTES = 120;
export const RESEARCH_CLOCK_PATTERN = CLOCK;
export function resolveResearchOperatingSettings(source: CognitionSource) {
    const family = cognitionFamily(source.sex);
    const c = source.cognition ?? {};
    // The same rules as normalizeCognitionOverrides (strict): HH:MM, and start and end must differ.
    const clock = (key: "researchStartTime" | "researchEndTime", fallback: string): string => {
        const value = c[key];
        if (value === undefined) return fallback;
        if (typeof value !== "string" || !RESEARCH_CLOCK_PATTERN.test(value)) throw new Error(`cognition.${key} must be HH:MM (00:00-23:59).`);
        return value;
    };
    const startTime = clock("researchStartTime", DEFAULT_RESEARCH_START_TIME);
    const endTime = clock("researchEndTime", DEFAULT_RESEARCH_END_TIME);
    if (family !== "synthetic" && startTime === endTime) {
        throw new Error("Research start and end times must differ; use researchEnabled to disable scheduling.");
    }
    // v0.8.15.9: a card without the setting gets the default, and research is OFF by default.
    // Before, a missing key meant ON, so a card without it researched although new Characters start with it OFF.
    return { enabled: family !== "ai" && c.researchEnabled === true, family,
        startTime, endTime, allDay: family === "synthetic", intervalMinutes: resolveResearchIntervalMinutes(source) };
}
/** v0.8.11.4: the per-Character gap between scheduled research model calls; whole minutes, clamped to 1-120, absent = 30. */
export function resolveResearchIntervalMinutes(source: CognitionSource | null | undefined): number {
    const value = source?.cognition?.researchIntervalMinutes;
    return Number.isInteger(value)
        ? Math.max(MIN_RESEARCH_INTERVAL_MINUTES, Math.min(MAX_RESEARCH_INTERVAL_MINUTES, Number(value)))
        : DEFAULT_RESEARCH_INTERVAL_MINUTES;
}
export function resolveResearchIntervalMs(source: CognitionSource | null | undefined): number {
    return resolveResearchIntervalMinutes(source) * 60_000;
}
/** v0.8.19.229: a research temperament's default for the type (looking for counter-evidence: 1 for an AI and a Synthetic). */
export function researchTemperamentDefault(key: "counterEvidenceSeeking" | "curiosityBreadth", sex: string | undefined): number {
    return key === "counterEvidenceSeeking" && ["ai", "synthetic"].includes(cognitionFamily(sex)) ? 1 : 0.5;
}
/** v0.8.19.229: the Character's research temperament (0-1), the type's default when the card has none. */
export function resolveResearchTemperament(source: CognitionSource | null | undefined): { counterEvidenceSeeking: number; curiosityBreadth: number } {
    const value = (key: "counterEvidenceSeeking" | "curiosityBreadth"): number => {
        const raw = source?.cognition?.[key];
        return typeof raw === "number" && Number.isFinite(raw) && raw >= 0 && raw <= 1 ? raw : researchTemperamentDefault(key, source?.sex);
    };
    return { counterEvidenceSeeking: value("counterEvidenceSeeking"), curiosityBreadth: value("curiosityBreadth") };
}
/** v0.8.19.231: the five settings of how hard an inconvenient memory is to recall (CognitionOverrides). */
export const RECALL_AVOIDANCE_KEYS = ["recallAvoidSelfImage", "recallAvoidValues", "recallAvoidBeliefs", "recallAvoidPain", "recallAvoidShame"] as const;
export type RecallAvoidanceKey = typeof RECALL_AVOIDANCE_KEYS[number];
/** v0.8.19.231: their default for the type: 0 for an AI and a Synthetic, else 0.5. */
export function recallAvoidanceDefault(sex: string | undefined): number {
    return ["ai", "synthetic"].includes(cognitionFamily(sex)) ? 0 : 0.5;
}
/** v0.8.19.231: the Character's five settings (0-1), the type's default where the card has none. */
export function resolveRecallAvoidance(source: CognitionSource | null | undefined): Record<RecallAvoidanceKey, number> {
    const fallback = recallAvoidanceDefault(source?.sex);
    const value = (key: RecallAvoidanceKey): number => {
        const raw = source?.cognition?.[key];
        return typeof raw === "number" && Number.isFinite(raw) && raw >= 0 && raw <= 1 ? raw : fallback;
    };
    return Object.fromEntries(RECALL_AVOIDANCE_KEYS.map((key) => [key, value(key)] as const)) as Record<RecallAvoidanceKey, number>;
}
/** v0.8.19.233: the association depth (0-1), 0.5 when the card has none. */
export const DEFAULT_ASSOCIATION_DEPTH = 0.5;
/** T210: the searches of one utterance when the card does not say (cognition.webSearchLimit). */
export const DEFAULT_WEB_SEARCH_LIMIT = 4;
/**
 * T210 (R15): the fewest and the most searches of one utterance a card may set: the one range of the card's check
 * (withWebSearchLimit) and the screens' field (webSearchLimitOffer). Claude is sent the number as max_uses as it is.
 */
export const MIN_WEB_SEARCH_LIMIT = 1;
export const MAX_WEB_SEARCH_LIMIT = 20;
/**
 * T210: the providers whose searches of one utterance Yaori can bound, so the card's cognition.webSearchLimit is taken: Anthropic
 * (the web search tool's max_uses, model.ts) and those whose searches Yaori makes itself with its own tool (model.ts LocalModel:
 * a local LLM, a router's model and the AI services of CHAT_SERVICES). The other providers search by themselves and their
 * requests have no such number: the screens do not offer it for them.
 */
const WEB_SEARCH_LIMIT_PROVIDERS: ReadonlySet<string> = new Set(["anthropic", "local", "router", "mistral", "deepseek", "moonshot"]);
/**
 * T210: what the screens are told of a model of `provider`: the default and the range of the searches of one utterance when it
 * takes the number, else nothing.
 */
export function webSearchLimitOffer(provider: string): { webSearchLimitDefault?: number; webSearchLimitMin?: number; webSearchLimitMax?: number } {
    return WEB_SEARCH_LIMIT_PROVIDERS.has(provider)
        ? { webSearchLimitDefault: DEFAULT_WEB_SEARCH_LIMIT, webSearchLimitMin: MIN_WEB_SEARCH_LIMIT, webSearchLimitMax: MAX_WEB_SEARCH_LIMIT } : {};
}
/** T210 (R13: the one fallback, of the card and of a request): the searches of one utterance as given, else 4. */
export function webSearchLimitOrDefault(limit: number | undefined): number {
    return limit ?? DEFAULT_WEB_SEARCH_LIMIT;
}
/** T210: the searches one utterance of the Character may make: its card's (checked when the card was read), else 4. */
export function resolveWebSearchLimit(source: CognitionSource | null | undefined): number {
    return webSearchLimitOrDefault(source?.cognition?.webSearchLimit);
}
export function resolveAssociationDepth(source: CognitionSource | null | undefined): number {
    const value = source?.cognition?.associationDepth;
    return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1 ? value : DEFAULT_ASSOCIATION_DEPTH;
}
export function resolveResearchThreshold(source: CognitionSource | null | undefined): number {
    const value = source?.cognition?.researchThreshold;
    return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1
        ? value : DEFAULT_RESEARCH_THRESHOLD;
}
/**
 * v0.8.15.26: the Character types (a card's `sex`). The one list and the one check: the Character, Heaven's Door and
 * Gold Experience check a type with characterType / characterTypeProblem. A type that is not decided is "unspecified";
 * a missing type is an error like any other value (before, cognitionFamily took a missing type as Human).
 */
export const CHARACTER_TYPES = Object.freeze(["male", "female", "diverse", "ai", "prosthetic", "synthetic", "unspecified"] as const);
export type CharacterType = (typeof CHARACTER_TYPES)[number];
/** Why `value` is not a Character type (null when it is one). `where` names the card or file when the caller knows it. */
export function characterTypeProblem(value: unknown, where?: string): string | null {
    if (typeof value === "string" && (CHARACTER_TYPES as readonly string[]).includes(value)) return null;
    const found = value === undefined || value === null || value === "" ? "it has none" : `it is ${JSON.stringify(String(value).slice(0, 40))}`;
    return `${where ? `${where}: ` : ""}Character type (sex) must be one of ${CHARACTER_TYPES.join(" / ")} (${found}).`;
}
/** `value` as a Character type; anything else (also a missing type) is an error (characterTypeProblem). */
export function characterType(value: unknown, where?: string): CharacterType {
    const problem = characterTypeProblem(value, where);
    if (problem !== null) throw new Error(problem);
    return value as CharacterType;
}
export function cognitionFamily(sex: string | undefined): "human" | "prosthetic" | "synthetic" | "ai" {
    const type = characterType(sex);
    // v0.8.13.22: "unspecified" (type not set) is Human.
    if (type === "male" || type === "female" || type === "diverse" || type === "unspecified") return "human";
    return type;
}
/**
 * v0.8.15.16: how Active Context (Active Context) is weighed follows its size, for every type: 0 uses
 * none and calls no model; 1-18 is weighed by the Character's model; 19-64 is ranked locally (CPU). The former switch
 * "evaluate Active Context with the Character's LLM" (cognition.activeContextLlm, Synthetic only) is gone. An AI has no Active Context.
 */
export const ACTIVE_CONTEXT_LLM_MAX = 18;
export function activeContextLlmEnabled(source: CognitionSource): boolean {
    const profile = resolveCognitionProfile(source);
    return profile.family !== "ai" && profile.activeChunks >= 1 && profile.activeChunks <= ACTIVE_CONTEXT_LLM_MAX;
}
export function cognitionLimits(sex: string | undefined) {
    const family = cognitionFamily(sex);
    if (family === "human") return { min: 5, max: 9 };
    if (family === "prosthetic") return { min: 0, max: 18 };
    return { min: 0, max: 64 };
}
const DEFAULT = Object.freeze({ activeChunks: 7, liveMessages: 24, episodicMemory: true, longTermMemory: true, jsonlDirectAccess: false, semanticKnowledge: true, acquiredIdentity: true, groupDirectReply: false });
const AI_DEFAULT_LIVE_MESSAGES = 64;
const AI = Object.freeze({ activeChunks: 0, liveMessages: AI_DEFAULT_LIVE_MESSAGES, episodicMemory: false, longTermMemory: false, jsonlDirectAccess: false, semanticKnowledge: false, acquiredIdentity: false, groupDirectReply: false });
export type EffectiveCognition = { activeChunks: number; liveMessages: number; episodicMemory: boolean; longTermMemory: boolean; jsonlDirectAccess: boolean; semanticKnowledge: boolean; acquiredIdentity: boolean; groupDirectReply: boolean; family: ReturnType<typeof cognitionFamily> };
export function resolveCognitionProfile(source: CognitionSource): EffectiveCognition {
    const family = cognitionFamily(source.sex);
    const c = source.cognition ?? {};
    if (family === "ai") {
        const liveMessages = Number.isInteger(c.liveMessages)
            ? Math.max(0, Math.min(64, Number(c.liveMessages)))
            : AI_DEFAULT_LIVE_MESSAGES;
        // v0.8.14.6: an AI may search its past conversations (Complete Memory); OFF unless turned on.
        return { ...AI, liveMessages, jsonlDirectAccess: c.jsonlDirectAccess === true, groupDirectReply: c.groupDirectReply === true, family };
    }
    const limits = cognitionLimits(source.sex);
    const integer = (v: unknown, fallback: number, min: number, max: number) =>
        Number.isInteger(v) ? Math.max(min, Math.min(max, Number(v))) : fallback;
    return {
        family,
        activeChunks: integer(c.activeChunks, 7, limits.min, limits.max),
        liveMessages: integer(c.liveMessages, 24, 0, 64),
        episodicMemory: typeof c.episodicMemory === "boolean" ? c.episodicMemory : true,
        longTermMemory: typeof c.longTermMemory === "boolean" ? c.longTermMemory : true,
        jsonlDirectAccess: typeof c.jsonlDirectAccess === "boolean" ? c.jsonlDirectAccess : false,
        semanticKnowledge: typeof c.semanticKnowledge === "boolean" ? c.semanticKnowledge : true,
        acquiredIdentity: typeof c.acquiredIdentity === "boolean" ? c.acquiredIdentity : true,
        groupDirectReply: c.groupDirectReply === true,
    };
}
/** v0.8.15.168: in group chats the speaking model decides and answers in one call (no Speech Intent). */
export function groupDirectReplyEnabled(source: CognitionSource): boolean {
    return resolveCognitionProfile(source).groupDirectReply;
}
/** v0.8.15.18: Research results (Semantic Knowledge) is recalled and indexed (never for an AI). */
export function semanticKnowledgeEnabled(source: CognitionSource): boolean {
    return resolveCognitionProfile(source).semanticKnowledge;
}
/** v0.8.15.18: Acquired Identity (Acquired Identity) is formed and used (never for an AI). */
export function acquiredIdentityEnabled(source: CognitionSource): boolean {
    return resolveCognitionProfile(source).acquiredIdentity;
}
/**
 * v0.8.19.217: autonomous research is not finished, so it is switched off: a card's researchEnabled is not taken (a Character reads
 * its card without it, and Heaven's Door saves a card without it), and the screens show the switch unchecked and disabled
 * (Heaven's Door public/auto-mark.js has the same value). true when it is finished.
 */
// v0.8.19.229 (stage 2 of the redesign): available again.
export const AUTONOMOUS_RESEARCH_AVAILABLE: boolean = true;
/** Whether the card's cognition asks for research and research is available. */
const researchAsked = (raw: CognitionOverrides): boolean => AUTONOMOUS_RESEARCH_AVAILABLE && raw.researchEnabled === true;
/**
 * v0.8.22.72 (R10, R13): the fields a card's cognition may have, and the one check of them, for the Character (config.ts) and
 * Heaven's Door (character-store.ts) alike. A field of another version (such as the name `episodicMemory` had before
 * 0.8.22.72) is an error naming it; it is not read as another field nor dropped when the card is saved again.
 */
export const COGNITION_FIELDS: Readonly<Record<keyof CognitionOverrides, true>> = {
    activeChunks: true, researchThreshold: true, researchIntervalMinutes: true, researchEnabled: true,
    researchStartTime: true, researchEndTime: true, liveMessages: true, episodicMemory: true,
    longTermMemory: true, jsonlDirectAccess: true, semanticKnowledge: true, acquiredIdentity: true, // v0.8.15.18
    groupDirectReply: true, // v0.8.15.168
    consultModels: true, // v0.8.19.115
    makeOwnVoices: true, // T49
    showInnerTalk: true, // v0.8.19.122
    counterEvidenceSeeking: true, curiosityBreadth: true, // v0.8.19.229
    recallAvoidSelfImage: true, recallAvoidValues: true, recallAvoidBeliefs: true, recallAvoidPain: true, recallAvoidShame: true, // v0.8.19.231
    associationDepth: true, // v0.8.19.233
    webSearchLimit: true, // T210
    sleepBedTime: true, sleepWakeTime: true, // T300
};
export function assertKnownCognitionFields(value: unknown, location: string): asserts value is CognitionOverrides {
    assertKnownFields(value, COGNITION_FIELDS, location);
}


export function normalizeCognitionOverrides(sex: string | undefined, raw: CognitionOverrides | undefined, strict = true): CognitionOverrides | undefined {
    if (!raw) return undefined;
    if (cognitionFamily(sex) === "ai") return aiCognitionOverrides(raw, strict);
    const result: CognitionOverrides = {};
    withResearchSchedule(raw, result, strict, sex);
    withResearchTemperament(raw, result, strict, sex); // v0.8.19.229
    withRecallAvoidance(raw, result, strict, sex); // v0.8.19.231
    withAssociationDepth(raw, result, strict); // v0.8.19.233
    withMemoryAndLimits(raw, result, strict, sex);
    withConsultModels(raw, result, strict); // v0.8.19.115
    withMakeOwnVoices(raw, result, strict); // T49
    withShowInnerTalk(raw, result, strict); // v0.8.19.122
    withWebSearchLimit(raw, result, strict); // T210
    withSleepHours(raw, result, strict, sex); // T300
    return Object.keys(result).length ? result : undefined;
}


/** T300 (from normalizeCognitionOverrides): the bedtime and wake-up time, both HH:MM or neither (a type that does not sleep: none). */
function withSleepHours(raw: CognitionOverrides, result: CognitionOverrides, strict: boolean, sex: string | undefined): void {
    const { sleepBedTime: bed, sleepWakeTime: wake } = raw;
    if (bed === undefined && wake === undefined) return;
    const valid = typeof bed === "string" && typeof wake === "string" && RESEARCH_CLOCK_PATTERN.test(bed) && RESEARCH_CLOCK_PATTERN.test(wake);
    if (strict && !valid) throw new Error("cognition.sleepBedTime and cognition.sleepWakeTime must both be HH:MM (00:00-23:59).");
    if (valid && hasLivingBrain(cognitionFamily(sex))) { result.sleepBedTime = bed; result.sleepWakeTime = wake; }
}


/** v0.8.19.229 (from normalizeCognitionOverrides, complexity rule B): an AI's cognition (no research, no memories but Complete Memory). */
function aiCognitionOverrides(raw: CognitionOverrides, strict: boolean): CognitionOverrides | undefined {
    const result: CognitionOverrides = {};
    withAiLiveMessages(raw, result, strict);
    // v0.8.14.6: Complete Memory, OFF by default for an AI.
    if (raw.jsonlDirectAccess !== undefined) {
        if (strict && typeof raw.jsonlDirectAccess !== "boolean") throw new Error("cognition.jsonlDirectAccess must be boolean.");
        if (raw.jsonlDirectAccess === true) result.jsonlDirectAccess = true;
    }
    // v0.8.15.168: a group answered without Speech Intent, OFF by default (an AI speaks in groups too).
    if (raw.groupDirectReply !== undefined) {
        if (strict && typeof raw.groupDirectReply !== "boolean") throw new Error("cognition.groupDirectReply must be boolean.");
        if (raw.groupDirectReply === true) result.groupDirectReply = true;
    }
    withConsultModels(raw, result, strict); // v0.8.19.115
    withMakeOwnVoices(raw, result, strict); // T49
    withShowInnerTalk(raw, result, strict); // v0.8.19.122
    withWebSearchLimit(raw, result, strict); // T210
    return Object.keys(result).length ? result : undefined;
}

/** T210: the searches of one utterance, an integer from MIN_WEB_SEARCH_LIMIT to MAX_WEB_SEARCH_LIMIT; stored only when not 4. */
function withWebSearchLimit(raw: CognitionOverrides, result: CognitionOverrides, strict: boolean): void {
    if (raw.webSearchLimit === undefined) return;
    const value = raw.webSearchLimit;
    const valid = typeof value === "number" && Number.isInteger(value) && value >= MIN_WEB_SEARCH_LIMIT && value <= MAX_WEB_SEARCH_LIMIT;
    if (strict && !valid) throw new Error(`cognition.webSearchLimit must be an integer from ${MIN_WEB_SEARCH_LIMIT} to ${MAX_WEB_SEARCH_LIMIT}.`);
    if (valid && value !== DEFAULT_WEB_SEARCH_LIMIT) result.webSearchLimit = value;
}

/** v0.8.19.229 (from normalizeCognitionOverrides): an AI's live messages (0-64, absent = 64). */
function withAiLiveMessages(raw: CognitionOverrides, result: CognitionOverrides, strict: boolean): void {
    if (raw.liveMessages === undefined) return;
    const value = Number(raw.liveMessages);
    if (strict && (!Number.isInteger(value) || value < 0 || value > 64)) {
        throw new Error("liveMessages: 0-64 integer required.");
    }
    const liveMessages = Number.isInteger(value) ? Math.max(0, Math.min(64, value)) : AI_DEFAULT_LIVE_MESSAGES;
    if (liveMessages !== AI_DEFAULT_LIVE_MESSAGES) result.liveMessages = liveMessages;
}

/** v0.8.19.229 (from normalizeCognitionOverrides, complexity rule B): when and how often the Character researches. */
function withResearchSchedule(raw: CognitionOverrides, result: CognitionOverrides, strict: boolean, sex: string | undefined): void {
    withResearchSwitch(raw, result, strict);
    withResearchHours(raw, result, strict, sex);
    withResearchThreshold(raw, result, strict);
    withResearchInterval(raw, result, strict);
}

/** v0.8.19.229 (from withResearchSchedule): whether it researches. */
function withResearchSwitch(raw: CognitionOverrides, result: CognitionOverrides, strict: boolean): void {
    if (raw.researchEnabled !== undefined) {
        if (strict && typeof raw.researchEnabled !== "boolean") throw new Error("cognition.researchEnabled must be boolean.");
        // v0.8.15.9: OFF is the default, so only ON is written. v0.8.19.217: and only while research is available.
        if (researchAsked(raw)) result.researchEnabled = true;
    }
}

/** v0.8.19.229 (from withResearchSchedule): between which times it researches (a Synthetic all day). */
function withResearchHours(raw: CognitionOverrides, result: CognitionOverrides, strict: boolean, sex: string | undefined): void {
    for (const key of ["researchStartTime", "researchEndTime"] as const) {
        const value = raw[key];
        const fallback = key === "researchStartTime" ? DEFAULT_RESEARCH_START_TIME : DEFAULT_RESEARCH_END_TIME;
        if (value === undefined) continue;
        const valid = typeof value === "string" && RESEARCH_CLOCK_PATTERN.test(value);
        if (strict && !valid) throw new Error(`cognition.${key} must be HH:MM (00:00-23:59).`);
        if (valid && value !== fallback && cognitionFamily(sex) !== "synthetic") result[key] = value;
    }
    withDifferentResearchHours(result, strict);
}

/** v0.8.19.229 (from withResearchHours): a start the same as the end is an error (strict), else both are dropped. */
function withDifferentResearchHours(result: CognitionOverrides, strict: boolean): void {
    if ((result.researchStartTime ?? DEFAULT_RESEARCH_START_TIME) === (result.researchEndTime ?? DEFAULT_RESEARCH_END_TIME)) {
        if (strict) throw new Error("Research start and end times must differ; use researchEnabled to disable scheduling.");
        delete result.researchStartTime; delete result.researchEndTime;
    }
}

/** v0.8.19.229 (from withResearchSchedule): the activation above which an interest is researched (0-1). */
function withResearchThreshold(raw: CognitionOverrides, result: CognitionOverrides, strict: boolean): void {
    if (raw.researchThreshold !== undefined) {
        const value = raw.researchThreshold;
        const valid = typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
        if (strict && !valid) throw new Error("cognition.researchThreshold must be a finite number from 0 to 1.");
        if (valid && value !== DEFAULT_RESEARCH_THRESHOLD) result.researchThreshold = value;
    }
}

/** v0.8.19.229 (from withResearchSchedule): the minutes between research model calls. */
function withResearchInterval(raw: CognitionOverrides, result: CognitionOverrides, strict: boolean): void {
    if (raw.researchIntervalMinutes !== undefined) {
        const value = Number(raw.researchIntervalMinutes);
        if (strict && (typeof raw.researchIntervalMinutes !== "number" || !Number.isInteger(value)
            || value < MIN_RESEARCH_INTERVAL_MINUTES || value > MAX_RESEARCH_INTERVAL_MINUTES)) {
            throw new Error(`cognition.researchIntervalMinutes: an integer from ${MIN_RESEARCH_INTERVAL_MINUTES} to ${MAX_RESEARCH_INTERVAL_MINUTES} is required.`);
        }
        const v = Number.isInteger(value)
            ? Math.max(MIN_RESEARCH_INTERVAL_MINUTES, Math.min(MAX_RESEARCH_INTERVAL_MINUTES, value)) : DEFAULT_RESEARCH_INTERVAL_MINUTES;
        if (v !== DEFAULT_RESEARCH_INTERVAL_MINUTES) result.researchIntervalMinutes = v;
    }
}

/** v0.8.19.229 (stage 2 of the redesign): the research temperament, each 0-1; stored only when not the type's default. */
function withResearchTemperament(raw: CognitionOverrides, result: CognitionOverrides, strict: boolean, sex: string | undefined): void {
    for (const key of ["counterEvidenceSeeking", "curiosityBreadth"] as const) {
        if (raw[key] === undefined) continue;
        const value = raw[key];
        const valid = typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
        if (strict && !valid) throw new Error(`cognition.${key} must be a finite number from 0 to 1.`);
        if (valid && value !== researchTemperamentDefault(key, sex)) result[key] = value;
    }
}

/** v0.8.19.231 (stage 3b of the redesign): how hard an inconvenient memory is to recall, each 0-1; stored only when not the type's default. */
function withRecallAvoidance(raw: CognitionOverrides, result: CognitionOverrides, strict: boolean, sex: string | undefined): void {
    for (const key of RECALL_AVOIDANCE_KEYS) {
        if (raw[key] === undefined) continue;
        const value = raw[key];
        const valid = typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
        if (strict && !valid) throw new Error(`cognition.${key} must be a finite number from 0 to 1.`);
        if (valid && value !== recallAvoidanceDefault(sex)) result[key] = value;
    }
}

/** v0.8.19.233 (stage 4a of the redesign): the association depth, 0-1; stored only when not 0.5. */
function withAssociationDepth(raw: CognitionOverrides, result: CognitionOverrides, strict: boolean): void {
    if (raw.associationDepth === undefined) return;
    const value = raw.associationDepth;
    const valid = typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
    if (strict && !valid) throw new Error("cognition.associationDepth must be a finite number from 0 to 1.");
    if (valid && value !== DEFAULT_ASSOCIATION_DEPTH) result.associationDepth = value;
}

/** v0.8.19.229 (from normalizeCognitionOverrides, complexity rule B): the memories' sizes and switches. */
function withMemoryAndLimits(raw: CognitionOverrides, result: CognitionOverrides, strict: boolean, sex: string | undefined): void {
    withMemorySizes(raw, result, strict, sex);
    withMemorySwitches(raw, result, strict);
    withLongTermEpisodes(result, strict);
}

/**
 * v0.8.22.73 (Q15-A): Long-term Memory is made from the episodes of Recent Episodic Memory, so it is on only with it: a card with
 * Long-term Memory on (the default) and Recent Episodic Memory off is an error naming both (the editors turn the one on with the other).
 * Normalized without `strict` (a new Character's settings: Add a Character, provisioning), Recent Episodic Memory is turned on
 * instead, as the editors turn it on with Long-term Memory.
 */
function withLongTermEpisodes(result: CognitionOverrides, strict: boolean): void {
    if (result.episodicMemory !== false || result.longTermMemory === false) return;
    if (strict) throw new Error("cognition.longTermMemory needs cognition.episodicMemory: Long-term Memory is made from the episodes (turn Recent Episodic Memory on, or Long-term Memory off).");
    delete result.episodicMemory;
}

/** v0.8.19.229 (from withMemoryAndLimits): the chunks of the Active Context and the live messages, within the type's limits. */
function withMemorySizes(raw: CognitionOverrides, result: CognitionOverrides, strict: boolean, sex: string | undefined): void {
    const limits = cognitionLimits(sex);
    for (const [key, min, max] of [["activeChunks", limits.min, limits.max], ["liveMessages", 0, 64]] as const) {
        if (raw[key] === undefined) continue;
        const value = Number(raw[key]);
        if (strict && (!Number.isInteger(value) || value < min || value > max)) {
            throw new Error(`${key}: an integer from ${min} to ${max} is required.`); // v0.8.19.222: English (was a wave dash)
        }
        const v = Number.isInteger(value) ? Math.max(min, Math.min(max, value)) : DEFAULT[key];
        if (v !== DEFAULT[key]) result[key] = v;
    }
}

/** v0.8.19.229 (from withMemoryAndLimits): the memories' switches (stored when not the default). */
function withMemorySwitches(raw: CognitionOverrides, result: CognitionOverrides, strict: boolean): void {
    for (const key of ["episodicMemory", "longTermMemory", "jsonlDirectAccess", "semanticKnowledge", "acquiredIdentity", "groupDirectReply"] as const) {
        if (raw[key] === undefined) continue;
        if (strict && typeof raw[key] !== "boolean") throw new Error(`cognition.${key} must be boolean.`);
        if (typeof raw[key] === "boolean" && raw[key] !== DEFAULT[key]) result[key] = raw[key];
    }
}

/** T49: whether the Character makes voices of its own inner meeting (and, with none yet, may think a reply over alone); stored only when true. */
function withMakeOwnVoices(raw: CognitionOverrides, result: CognitionOverrides, strict: boolean): void {
    if (raw.makeOwnVoices === undefined) return;
    if (strict && typeof raw.makeOwnVoices !== "boolean") throw new Error("cognition.makeOwnVoices must be boolean.");
    if (raw.makeOwnVoices === true) result.makeOwnVoices = true;
}
/** v0.8.19.122: whether the inner talk is shown; only `true` is stored (off by default). */
function withShowInnerTalk(raw: CognitionOverrides, result: CognitionOverrides, strict: boolean): void {
    if (raw.showInnerTalk === undefined) return;
    if (strict && typeof raw.showInnerTalk !== "boolean") throw new Error("cognition.showInnerTalk must be boolean.");
    if (raw.showInnerTalk === true) result.showInnerTalk = true;
}

/**
 * v0.8.19.132 (the answers): the ways of thinking a consulted AI model can be asked for, in the order of the
 * pull-down. "flat" asks for none (the model as it is); deliberation.ts has what each of the others asks for.
 */
// v0.8.19.133: angel and devil; otaku and fujoshi; custom, a way of thinking written as a prompt (its entry's `prompt`).
export const THINKING_PATTERNS = ["flat", "humor", "logic", "rational", "conservative", "innovative", "objective", "intuitive", "preference", "taste",
    "paternal", "male", "maternal", "female", "kingly", "hegemonic", "contrarian", "angel", "devil", "otaku", "fujoshi", "custom"] as const;
export type ThinkingPattern = (typeof THINKING_PATTERNS)[number];
/** v0.8.19.132: a consulted AI model as the card keeps it: its id (flat) or { model, pattern }. */
// v0.8.19.133: a "custom" one with its prompt.
// v0.9.2 (T49): `by: "character"`, a "custom" voice the Character made itself (deliberation.ts newVoiceEntry); absent: set in Heaven's Door.
export type ConsultEntry = string | { model: string; pattern: ThinkingPattern; prompt?: string; by?: "character" };
const CONSULT_MODEL_ID = /^[A-Za-z0-9._:-]{1,200}$/u;
/** v0.8.19.132: one entry as it is stored (a flat one as the bare id), or null when it is not one. */
export function consultEntry(value: unknown): ConsultEntry | null {
    if (typeof value === "string") return CONSULT_MODEL_ID.test(value) ? value : null;
    const { model, pattern } = (value && typeof value === "object" ? value : {}) as { model?: unknown; pattern?: unknown };
    if (typeof model !== "string" || !CONSULT_MODEL_ID.test(model) || !THINKING_PATTERNS.includes(pattern as ThinkingPattern)) return null;
    return entryOf(model, pattern as ThinkingPattern, value);
}
/**
 * v0.8.19.133: an entry of a known pattern: flat as the bare id; "custom" with its prompt (not empty, of any length: v0.8.23.4.1,
 * T87; until then at most 1,000 characters), else null.
 */
function entryOf(model: string, pattern: ThinkingPattern, value: unknown): ConsultEntry | null {
    const by = (value as { by?: unknown }).by;
    if (by !== undefined && (by !== "character" || pattern !== "custom")) return null; // v0.9.2 (T49): only a "custom" one is made by the Character
    if (pattern === "flat") return model;
    if (pattern !== "custom") return { model, pattern };
    const prompt = (value as { prompt?: unknown }).prompt;
    const text = typeof prompt === "string" ? prompt.trim() : "";
    return text ? { model, pattern, prompt: text, ...(by ? { by } : {}) } : null;
}
/** v0.8.19.132: the model and the pattern of an entry. */
export function consultParts(entry: ConsultEntry): { model: string; pattern: ThinkingPattern } {
    return typeof entry === "string" ? { model: entry, pattern: "flat" } : entry;
}
/** v0.8.19.132: the entries without repeats of the same model with the same pattern, in the order given. */
function uniqueConsultEntries(entries: ConsultEntry[]): ConsultEntry[] {
    const seen = new Set<string>();
    return entries.filter((entry) => {
        const { model, pattern, prompt } = consultParts(entry) as { model: string; pattern: ThinkingPattern; prompt?: string };
        const key = JSON.stringify([model, pattern, prompt]); // v0.8.19.133: the model, the pattern and a custom one's prompt (v0.9.2, T49: not who made it)
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

/** v0.8.19.115: the consulted AI models without repeats in the order given; an empty list is stored as absent. */
// v0.8.19.132: entries of an id or { model, pattern } (consultEntry).
function withConsultModels(raw: CognitionOverrides, result: CognitionOverrides, strict: boolean): void {
    if (raw.consultModels === undefined) return;
    const entries = Array.isArray(raw.consultModels) ? (raw.consultModels as unknown[]).map(consultEntry) : [null];
    const valid = entries.every((entry) => entry !== null);
    if (strict && !valid) throw new Error(`cognition.consultModels must be a list of AI model ids or of { model, pattern } (a "custom" one with its prompt, not empty, and by: "character" when the Character made it).`);
    const kept = valid ? uniqueConsultEntries(entries as ConsultEntry[]) : [];
    if (kept.length) result.consultModels = kept;
}

/**
 * v0.8.10.10: settings a NEW Character starts with (created from Akane Chat or Heaven's Door, or from a card that has no such setting).
 * T340: Recent Episodic Memory, Long-term Memory, Complete Memory and Web Search ON, autonomous research OFF (until T340 the
 * two memories started OFF); everything else the default. An AI has neither of the two memories (normalizeCognitionOverrides
 * leaves them out). Existing Characters are not changed. The Characters D4C copies from another program start with the two
 * memories OFF: D4C asks for that itself (its job.ts).
 */
export const NEW_CHARACTER_COGNITION: Readonly<CognitionOverrides> = Object.freeze({ episodicMemory: true, longTermMemory: true, researchEnabled: false, jsonlDirectAccess: true });
export function newCharacterCognitionDefaults(sex: string | undefined): { cognition?: CognitionOverrides; webSearch: true } {
    // v0.8.14.7: an AI starts with Complete Memory ON too (Yaori is AI that remembers).
    const cognition = normalizeCognitionOverrides(sex, { ...NEW_CHARACTER_COGNITION });
    return { ...(cognition ? { cognition } : {}), webSearch: true };
}
/**
 * v0.8.15.9: a loaded Character Card keeps the settings it has; a setting it does not have gets
 * the new-Character default (not the value an existing Character has without the key). Not strict: a bad value of an
 * imported card is dropped, not refused.
 */
export function loadedCardCognition(sex: string | undefined, cognition: CognitionOverrides | undefined): CognitionOverrides | undefined {
    const own = cognition && typeof cognition === "object" && !Array.isArray(cognition) ? cognition : {};
    return normalizeCognitionOverrides(sex, { ...NEW_CHARACTER_COGNITION, ...own }, false);
}
