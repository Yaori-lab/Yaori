/**
 * T132: a persona, one unit of a Character's mind: its cognition (the topics of its interests it puts in front, and with them the
 * acquired self-recognitions that belong to them: perception.ts), the memory it reads and writes, and its composition of models (its
 * AI model, whose entry of models.json names its Aux model and its deliberation model, and the voices of its inner meeting).
 * - The card itself is the first unit (its id is the Character's ID): its model and its cognition as the card has them.
 * - The card may list other personas (extensions.yaori.personas): each has an id, a name, a description (who it is) and, when it
 *   has them, its own topics, its own AI model and its own voices; what it does not write is the card's.
 * - Every unit uses the Character's one memory (its own databases: no other place keeps memories).
 * - The Character's definition (character.ts) is made from the unit in front. The card's own unit is the one in front: nothing
 *   brings another to the front yet.
 */
import type { CognitionOverrides, ConsultEntry } from "./cognition.ts";
import { normalizeCognitionOverrides } from "./cognition.ts";
import { topicName } from "./perception.ts";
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
};

const PERSONA_FIELDS = { id: true, name: true, description: true, topics: true, model: true, consultModels: true } satisfies Record<keyof PersonaCard, true>;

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

/** The parts a persona may have of its own: its topics, its AI model and its voices, each checked. */
function personaParts(entry: Record<string, unknown>, sex: string | undefined, modelExists: (id: string) => boolean, location: string): Pick<PersonaCard, "topics" | "model" | "consultModels"> {
    const topics = personaTopics(entry.topics, location);
    if (entry.model !== undefined && (typeof entry.model !== "string" || !modelExists(entry.model))) {
        throw new Error(`${location}.model ${String(entry.model)} does not exist in models.json (a persona names its AI model by its id).`);
    }
    const voices = personaVoices(entry.consultModels, sex, location);
    return {
        ...(topics ? { topics } : {}),
        ...(entry.model !== undefined ? { model: entry.model as string } : {}),
        ...(voices !== undefined ? { consultModels: voices } : {}),
    };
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
    if (names.some((name) => name === null)) throw new Error(`${location}.topics must be a list of topic names (texts that are not empty).`);
    return names as string[];
}

/** The units of a Character's mind: the card itself first, then each persona of its card, with what it does not write from the card. */
export function personaUnits(holder: PersonaHolder): PersonaUnit[] {
    const card: PersonaUnit = { id: holder.id, name: holder.name, description: null, topics: [], model: holder.model, consultModels: holder.cognition?.consultModels };
    return [card, ...(holder.personas ?? []).map((persona) => ({
        id: persona.id,
        name: persona.name,
        description: persona.description,
        topics: persona.topics ?? [],
        model: persona.model ?? card.model,
        consultModels: persona.consultModels ?? card.consultModels,
    }))];
}

/** The unit in front of the Character's mind: its card's own (nothing brings another persona to the front yet). */
export function personaInFront(holder: PersonaHolder): PersonaUnit {
    return personaUnits(holder)[0]!;
}

/** The Character's settings as one unit has them: its AI model and its voices in place of the card's (the rest is the Character's). */
export function settingsOfUnit<T extends PersonaHolder>(holder: T, unit: PersonaUnit): T {
    const { cognition: _card, ...rest } = holder;
    const { consultModels: _cardVoices, ...cognition } = holder.cognition ?? {};
    const withVoices: CognitionOverrides = unit.consultModels?.length ? { ...cognition, consultModels: unit.consultModels } : cognition;
    return { ...rest, model: unit.model, ...(Object.keys(withVoices).length ? { cognition: withVoices } : {}) } as T;
}
