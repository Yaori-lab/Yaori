/**
 * T132: a persona, one unit of a Character's mind: its cognition (the topics of its interests it puts in front, and with them the
 * acquired self-recognitions that belong to them: perception.ts), the memory it reads and writes, and its composition of models (its
 * AI model, whose entry of models.json names its Aux model and its deliberation model, and the voices of its inner meeting).
 * - The card itself is the first unit (its id is the Character's ID): its model and its cognition as the card has them.
 * - The card may list other personas (extensions.yaori.personas): each has an id, a name, a description (who it is) and, when it
 *   has them, its own topics, its own AI model and its own voices; what it does not write is the card's.
 * - Every unit uses the Character's one memory (its own databases: no other place keeps memories).
 * - The Character's definition (character.ts) is made from the unit in front. The card's own unit is in front at the start.
 * - 0.9.42.1.2 (T132, its part "what brings a persona to the front, and whether it goes back"): a persona comes to the front by its card's
 *   condition (`when`: a topic in front of the Character's perception, T47) or by the Character's own choice (an action of its reply,
 *   offered as a fact: R09). One not `stays` goes back to the card's own unit when what brought it ends (its condition no longer
 *   holds; chosen by itself: it answers in another chat); one that `stays` is in front until another comes. Which unit is in front
 *   is kept in this process's memory only (R07: no other place keeps it; the card's own is in front again after a restart).
 * - T132 (its part "memory: shared or separate"): a persona's `memory` is "shared" (absent: the card's own memory, as every unit had
 *   it) or "separate" (a memory of its own, in the Character's same databases and records: R07). What the Character records while a
 *   persona is in front says which one (`personaId` on the record; absent: the card's own, as every record before it). A unit reads
 *   only the records of its memory (separateMemory): a separate persona its own, the card and the shared ones all but the separate
 *   ones'; each memory's records are summarized into episodes by themselves, so none is lost. Nothing is removed or rewritten (R27): a record of a persona the card no longer lists, or one no longer separate, is the
 *   card's memory again.
 */
import type { CognitionOverrides, ConsultEntry } from "./cognition.ts";
import { normalizeCognitionOverrides } from "./cognition.ts";
import { topicKey, topicName } from "./perception.ts";
import { assertKnownFields } from "./stored-file.ts";
import { validateId, validateName } from "./character-card.ts"; // R13: the one rule of an ID and of a name

/** One persona as the card writes it (extensions.yaori.personas[]). */
export type PersonaCard = {
    id: string;
    name: string;
    description: string;
    /** The topic names (as the Character named the topics of its interests) this persona puts in front. Absent: none of its own. */
    topics?: string[];
    /** Its AI model (a models.json id). Absent: the card's. */
    model?: string;
    /** The voices of its inner meeting, in the shape of cognition.consultModels. Absent: the card's. */
    consultModels?: ConsultEntry[];
    /** 0.9.42.1.2: it comes to the front when the topic in front of the Character's perception is one of these. Absent: never by a condition. */
    when?: { topics: string[] };
    /** 0.9.42.1.2: true, it stays in front until another comes; absent or false, it goes back when what brought it ends. */
    stays?: boolean;
    /** T132: "separate", a memory of its own; "shared" or absent, the card's own memory. */
    memory?: "shared" | "separate";
};

const PERSONA_FIELDS = { id: true, name: true, description: true, topics: true, model: true, consultModels: true, when: true, stays: true, memory: true } satisfies Record<keyof PersonaCard, true>;
const WHEN_FIELDS = { topics: true } satisfies Record<keyof NonNullable<PersonaCard["when"]>, true>;

/**
 * The AI models the card's personas name, as the card stores them (before its check): the one reader of them for what must not
 * remove a model a persona uses (R13). An entry that is not a persona with a model of text names none here; the check at the
 * start is what refuses it with the card's name (R10).
 */
export function personaModels(personas: unknown): string[] {
    if (!Array.isArray(personas)) return [];
    return personas.flatMap((persona: unknown) => {
        const model = persona && typeof persona === "object" ? (persona as { model?: unknown }).model : undefined;
        return typeof model === "string" ? [model] : [];
    });
}

/** A unit of the Character's mind: what its definition is made from when it is in front. */
export type PersonaUnit = {
    id: string;
    name: string;
    /** Who it is in its own words; null for the card itself (the card's description and personality are who it is). */
    description: string | null;
    topics: string[];
    model: string;
    consultModels: ConsultEntry[] | undefined;
    /** 0.9.42.1.2: the topics that bring it to the front (none: no condition; the card's own unit has none). */
    when: string[];
    /** 0.9.42.1.2: whether it stays in front until another comes (the card's own unit: true, it is where the others go back to). */
    stays: boolean;
    /** T132: whether it has a memory of its own (the card's own unit: shared, it is the card's memory). */
    memory: "shared" | "separate";
};

/** What a Character's settings give a persona: its ID, name, type, AI model and cognition, and the personas its card lists. */
export type PersonaHolder = { id: string; name: string; sex?: string; model: string; cognition?: CognitionOverrides; personas?: PersonaCard[] };

/**
 * The card's personas, checked (R10: a list of a wrong shape is an error naming the place, never a default): absent stays absent;
 * modelExists says whether a models.json id is there (as the card's own model is checked).
 */
export function validatedPersonas(raw: unknown, holder: Pick<PersonaHolder, "id" | "sex">, modelExists: (id: string) => boolean, location: string): PersonaCard[] | undefined {
    if (raw === undefined) return undefined;
    if (!Array.isArray(raw)) throw new Error(`${location}.personas must be a list of personas.`);
    const seen = new Set<string>([holder.id]);
    return raw.map((entry: unknown, index: number) => {
        const persona = validatedPersona(entry, holder.sex, modelExists, `${location}.personas[${index}]`);
        if (seen.has(persona.id)) throw new Error(`${location}.personas[${index}].id ${persona.id} is the Character's ID or another persona's.`);
        seen.add(persona.id);
        return persona;
    });
}

function validatedPersona(entry: unknown, sex: string | undefined, modelExists: (id: string) => boolean, location: string): PersonaCard {
    assertKnownFields(entry, PERSONA_FIELDS, location);
    const { id, name, description } = entry as Record<string, unknown>;
    if (typeof id !== "string") throw new Error(`${location}.id must be a text.`);
    validateId(id, location);
    if (typeof name !== "string") throw new Error(`${location}.name must be a text.`);
    validateName(name.trim(), location);
    if (typeof description !== "string" || !description.trim()) throw new Error(`${location}.description must be a text that is not empty.`);
    return { id, name: name.trim(), description, ...personaParts(entry as Record<string, unknown>, sex, modelExists, location) };
}

/** The parts a persona may have of its own: its topics, its AI model and its voices, and (0.9.42.1.2) its condition and its staying, each checked. */
function personaParts(entry: Record<string, unknown>, sex: string | undefined, modelExists: (id: string) => boolean, location: string): Pick<PersonaCard, "topics" | "model" | "consultModels" | "when" | "stays" | "memory"> {
    const topics = personaTopics(entry.topics, `${location}.topics`);
    if (entry.model !== undefined && (typeof entry.model !== "string" || !modelExists(entry.model))) {
        throw new Error(`${location}.model ${String(entry.model)} does not exist in models.json (a persona names its AI model by its id).`);
    }
    const voices = personaVoices(entry.consultModels, sex, location);
    return {
        ...(topics ? { topics } : {}),
        ...(entry.model !== undefined ? { model: entry.model as string } : {}),
        ...(voices !== undefined ? { consultModels: voices } : {}),
        ...personaReturn(entry, location),
        ...personaMemory(entry.memory, location),
    };
}

/** T132: its memory, "shared" or "separate" (R10: another value is an error naming the place). */
function personaMemory(raw: unknown, location: string): Pick<PersonaCard, "memory"> {
    if (raw === undefined) return {};
    if (raw !== "shared" && raw !== "separate") throw new Error(`${location}.memory must be "shared" or "separate".`);
    return { memory: raw };
}

/** 0.9.42.1.2: its condition to come to the front (a list of topic names that is not empty) and whether it stays, each checked (R10). */
function personaReturn(entry: Record<string, unknown>, location: string): Pick<PersonaCard, "when" | "stays"> {
    if (entry.stays !== undefined && typeof entry.stays !== "boolean") throw new Error(`${location}.stays must be true or false.`);
    const stays = entry.stays === undefined ? {} : { stays: entry.stays as boolean };
    if (entry.when === undefined) return stays;
    assertKnownFields(entry.when, WHEN_FIELDS, `${location}.when`);
    const topics = personaTopics((entry.when as Record<string, unknown>).topics, `${location}.when.topics`);
    if (!topics?.length) throw new Error(`${location}.when.topics must be a list of topic names that is not empty.`);
    return { when: { topics }, ...stays };
}

/** A persona's voices, checked by the one rule of the card's voices (cognition.ts); an empty list is its own (no inner meeting). */
function personaVoices(raw: unknown, sex: string | undefined, location: string): ConsultEntry[] | undefined {
    if (raw === undefined) return undefined;
    try {
        return normalizeCognitionOverrides(sex, { consultModels: raw as ConsultEntry[] }, true)?.consultModels ?? [];
    } catch (error) {
        throw new Error(`${location}.consultModels: ${error instanceof Error ? error.message : String(error)}`);
    }
}

function personaTopics(raw: unknown, location: string): string[] | undefined {
    if (raw === undefined) return undefined;
    const names = Array.isArray(raw) ? raw.map(topicName) : [null];
    if (names.some((name) => name === null)) throw new Error(`${location} must be a list of topic names (texts that are not empty).`);
    return names as string[];
}

/** The units of a Character's mind: the card itself first, then each persona of its card, with what it does not write from the card. */
export function personaUnits(holder: PersonaHolder): PersonaUnit[] {
    const card: PersonaUnit = { id: holder.id, name: holder.name, description: null, topics: [], model: holder.model, consultModels: holder.cognition?.consultModels, when: [], stays: true, memory: "shared" };
    return [card, ...(holder.personas ?? []).map((persona) => ({
        id: persona.id,
        name: persona.name,
        description: persona.description,
        topics: persona.topics ?? [],
        model: persona.model ?? card.model,
        consultModels: persona.consultModels ?? card.consultModels,
        when: persona.when ? persona.when.topics : [], // absent: no condition (validatedPersona checked it)
        stays: persona.stays === true,
        memory: persona.memory ?? "shared",
    }))];
}

/**
 * T132: whose memory a record is, by the unit in front when it was made (`personaId`; absent: the card's own): a separate persona's
 * own, else the card's (a shared persona, the card itself, and a persona the card no longer lists: nothing is lost, R27).
 */
export function memoryOf(holder: PersonaHolder, personaId: string | undefined): string {
    const unit = personaId === undefined ? undefined : personaUnits(holder).find((item) => item.id === personaId);
    return unit?.memory === "separate" ? unit.id : holder.id;
}
/** T132: the separate memory a record is of, by its `personaId` (undefined: the card's own memory). */
export function separateMemory(holder: PersonaHolder, personaId: string | undefined): string | undefined {
    const memory = memoryOf(holder, personaId);
    return memory === holder.id ? undefined : memory;
}
/** T132: what a record made now says of the unit in front (the card's own: nothing, as every record before). */
export function recordedPersona(holder: PersonaHolder): { personaId?: string } {
    const front = personaInFront(holder);
    return front.id === holder.id ? {} : { personaId: front.id };
}

/** 0.9.42.1.2: how the unit in front came there: by its card's condition (the topic in front then) or by the Character's own choice (in that chat). */
export type FrontCause = { unitId: string; by: "condition"; topic: string } | { unitId: string; by: "self"; chatId: string };

/** 0.9.42.1.2: the unit in front of each Character's mind other than its card's own (in memory only: R07). */
const fronts = new Map<string, FrontCause>();

/** The unit in front of the Character's mind: its card's own, or (0.9.42.1.2) the one its condition or its own choice brought there. */
export function personaInFront(holder: PersonaHolder): PersonaUnit {
    const units = personaUnits(holder), front = fronts.get(holder.id);
    return units.find((unit) => unit.id === front?.unitId) ?? units[0]!;
}

/** 0.9.42.1.2: how the unit in front came there (null: the card's own is in front). */
export function frontCause(holder: Pick<PersonaHolder, "id">): FrontCause | null {
    return fronts.get(holder.id) ?? null;
}

/**
 * 0.9.42.1.2: puts a unit in front (the card's own: nothing kept). True when the unit in front changed, or (the audit's A4212-01: a
 * condition, then its own choice of the same unit in one reply, kept the condition's words in its prompt) how it came there and
 * when it goes back did: what it is told is made from this one state (character.ts characterInFront).
 */
function bringForward(holder: PersonaHolder, cause: FrontCause | null): boolean {
    const before = JSON.stringify([personaInFront(holder).id, fronts.get(holder.id) ?? null]);
    if (cause && cause.unitId !== holder.id) fronts.set(holder.id, cause);
    else fronts.delete(holder.id);
    return JSON.stringify([personaInFront(holder).id, fronts.get(holder.id) ?? null]) !== before;
}

/**
 * 0.9.42.1.2: the Character named the topic in front of it (T47). A persona whose condition names that topic comes to the front;
 * else a unit its condition brought, that does not stay, goes back to the card's own. True when the unit in front changed.
 */
export function frontAfterPerception(holder: PersonaHolder, topic: string): boolean {
    const key = topicKey(topic);
    if (!key) return false;
    const called = personaUnits(holder).slice(1).find((unit) => unit.when.some((name) => topicKey(name) === key));
    if (called) return called.id === personaInFront(holder).id ? false : bringForward(holder, { unitId: called.id, by: "condition", topic });
    const cause = fronts.get(holder.id);
    return cause?.by === "condition" && !personaInFront(holder).stays ? bringForward(holder, null) : false;
}

/**
 * 0.9.42.1.2: the Character itself brought a unit to the front, answering in `chatId` (a unit that is not its own: nothing changes).
 * Its own choice is kept over a card's condition for the same unit, whichever comes first (frontAfterPerception does not change a
 * unit already in front): it goes back as one it brought itself.
 */
export function frontChosen(holder: PersonaHolder, unitId: string, chatId: string): boolean {
    if (!personaUnits(holder).some((unit) => unit.id === unitId)) return false;
    return bringForward(holder, { unitId, by: "self", chatId });
}

/** 0.9.42.1.2: it answers in `chatId`: a unit it brought itself in another chat, that does not stay, goes back to the card's own. */
export function frontForChat(holder: PersonaHolder, chatId: string): boolean {
    const cause = fronts.get(holder.id);
    return cause?.by === "self" && cause.chatId !== chatId && !personaInFront(holder).stays ? bringForward(holder, null) : false;
}

/** 0.9.42.1.2: the units it may bring to the front itself: every unit but the one in front (the card's own among them when another is). */
export function unitsToBring(holder: PersonaHolder): { id: string; name: string; description: string | null }[] {
    const now = personaInFront(holder).id;
    return personaUnits(holder).filter((unit) => unit.id !== now).map(({ id, name, description }) => ({ id, name, description }));
}

/** The Character's settings as one unit has them: its AI model and its voices in place of the card's (the rest is the Character's). */
export function settingsOfUnit<T extends PersonaHolder>(holder: T, unit: PersonaUnit): T {
    const { cognition: _card, ...rest } = holder;
    const { consultModels: _cardVoices, ...cognition } = holder.cognition ?? {};
    const withVoices: CognitionOverrides = unit.consultModels?.length ? { ...cognition, consultModels: unit.consultModels } : cognition;
    return { ...rest, model: unit.model, ...(Object.keys(withVoices).length ? { cognition: withVoices } : {}) } as T;
}
