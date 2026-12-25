/**
 * T132 (R13): the one rule of a card's IDs and names, of a language tag (a chat's conversation language: conversation-language.ts,
 * and a persona's condition), and of the personas a card lists (extensions.yaori.personas), shared by the
 * Character (character-card.ts, config.ts, persona.ts: it checks its card when it starts) and Heaven's Door (personas.ts: what its
 * window saves), so that a save Heaven's Door accepts is a card the Character starts with. The two copies of this file
 * (heavens-door/src and independent-character-source/src) are byte-identical and import only files that are the same in both
 * (integration-tests: shared-files-v0.8.16.1).
 */
import type { ConsultEntry } from "./cognition.ts";
import { normalizeCognitionOverrides } from "./cognition.ts";
import { topicName } from "./interest-topic-names.ts";
import { assertKnownFields } from "./stored-file.ts";

/**
 * The one rule of an ID of a Character's mind (R13): the Character's ID (config.ts) and a persona's. Not in config.ts, because
 * Character provisioning runs before config.ts can be imported.
 */
export function validateId(id: string, label: string): void {
    if (!/^[A-Za-z0-9_-]{1,64}$/u.test(id)) {
        throw new Error(`${label} ID must be 1-64 characters of letters, digits, '_' or '-'.`);
    }
    if (id === "user") throw new Error(`${label} ID cannot be the reserved word user.`);
}

/** The one rule of a name (R13; the caller trims it): the Character's, its card's, a persona's and a provisioning request's: 1-80 characters. */
export function validateName(name: string, label: string): void {
    if (!name || name.length > 80) throw new Error(`${label} name must be 1-80 characters.`);
}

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
    when?: { topics?: string[]; languages?: string[]; views?: string[]; called?: boolean };
    /** 0.9.42.1.2: true, it stays in front until another comes; absent or false, it goes back when what brought it ends. */
    stays?: boolean;
    /** T132: "separate", "one-way" or "external", a memory of its own (what it and the card read: memoriesRead); "shared" or absent, the card's own memory. */
    memory?: PersonaMemory;
};

/** T132: the kinds of a persona's memory (the module comment). */
export type PersonaMemory = "shared" | "separate" | "one-way" | "external";
export const PERSONA_MEMORIES: readonly PersonaMemory[] = ["shared", "separate", "one-way", "external"];

const PERSONA_FIELDS = { id: true, name: true, description: true, topics: true, model: true, consultModels: true, when: true, stays: true, memory: true } satisfies Record<keyof PersonaCard, true>;
const WHEN_FIELDS = { topics: true, languages: true, views: true, called: true } satisfies Record<keyof NonNullable<PersonaCard["when"]>, true>;

/**
 * The card's personas, checked (R10: a list of a wrong shape is an error naming the place, never a default): absent stays absent;
 * modelExists says whether a models.json id is there (as the card's own model is checked).
 */
export function validatedPersonas(raw: unknown, holder: { id: string; sex?: string }, modelExists: (id: string) => boolean, location: string): PersonaCard[] | undefined {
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

/** T132: its memory, one of PERSONA_MEMORIES (R10: another value is an error naming the place). */
function personaMemory(raw: unknown, location: string): Pick<PersonaCard, "memory"> {
    if (raw === undefined) return {};
    if (!PERSONA_MEMORIES.includes(raw as PersonaMemory)) throw new Error(`${location}.memory must be ${PERSONA_MEMORIES.map((kind) => `"${kind}"`).join(", ")}.`);
    return { memory: raw as PersonaMemory };
}

/** 0.9.42.1.2: its condition to come to the front (a list of topic names that is not empty) and whether it stays, each checked (R10). */
function personaReturn(entry: Record<string, unknown>, location: string): Pick<PersonaCard, "when" | "stays"> {
    if (entry.stays !== undefined && typeof entry.stays !== "boolean") throw new Error(`${location}.stays must be true or false.`);
    const stays = entry.stays === undefined ? {} : { stays: entry.stays as boolean };
    return entry.when === undefined ? stays : { when: personaWhen(entry.when, `${location}.when`), ...stays };
}

/** T132: its condition: topics, languages, views (each a list that is not empty) or called, at least one (R10). */
function personaWhen(when: unknown, location: string): NonNullable<PersonaCard["when"]> {
    assertKnownFields(when, WHEN_FIELDS, location);
    const raw = when as Record<string, unknown>;
    const lists = {
        topics: personaTopics(raw.topics, `${location}.topics`),
        languages: personaLanguages(raw.languages, `${location}.languages`),
        views: personaTopics(raw.views, `${location}.views`), // a view's name, as the Character named it (a text that is not empty)
    };
    if (raw.called !== undefined && raw.called !== true) throw new Error(`${location}.called must be true (or absent).`);
    for (const [name, list] of Object.entries(lists)) {
        if (list?.length === 0) throw new Error(`${location}.${name} must be a list that is not empty (of ${name === "languages" ? "language tags" : `${name.slice(0, -1)} names`}).`);
    }
    const result = Object.fromEntries(Object.entries(lists).filter(([, list]) => list?.length)) as NonNullable<PersonaCard["when"]>;
    if (raw.called === true) result.called = true;
    if (!Object.keys(result).length) throw new Error(`${location} must name topics, languages or views (lists that are not empty), or be called: true.`);
    return result;
}

/**
 * The one rule of a language tag (BCP 47), canonical (Intl.getCanonicalLocales; "_" read as "-"): a chat's conversation language and
 * a persona's condition. "und" (no language) and a text of more than 64 characters are not one. `what` names it in the error.
 */
export function canonicalLanguageTag(value: unknown, what: string): string {
    if (typeof value !== "string") throw new Error(`${what} must be a BCP 47 language tag.`);
    const normalized = value.trim().replaceAll("_", "-");
    if (!normalized || normalized.length > 64) throw new Error(`${what} must be a BCP 47 language tag.`);
    let canonical: string;
    try { canonical = Intl.getCanonicalLocales(normalized)[0] ?? ""; }
    catch { throw new Error(`Invalid BCP 47 ${what}: ${normalized}`); }
    if (!canonical || canonical.split("-", 1)[0]!.toLowerCase() === "und") throw new Error(`Invalid BCP 47 ${what}: ${normalized}`);
    return canonical;
}

/** T132: a condition's conversation languages, each a language tag by the one rule (canonicalLanguageTag; R10: one that is not is an error naming the place). */
function personaLanguages(raw: unknown, location: string): string[] | undefined {
    if (raw === undefined) return undefined;
    if (!Array.isArray(raw)) throw new Error(`${location} must be a list of language tags (BCP 47, such as "en" or "pt-BR").`);
    return raw.map((tag, index) => {
        try { return canonicalLanguageTag(tag, "language tag"); }
        catch (error) { throw new Error(`${location}[${index}] is not a language tag (BCP 47, such as "en" or "pt-BR"): ${(error as Error).message}`); }
    });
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
