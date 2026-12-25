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
 * - T132 (its part "memory: one way, and an outside memory added"): a persona's `memory` may also be "one-way" (a possession: it has a
 *   memory of its own and, in front, reads the card's own memory too; the card does not read its memory) or "external" (a medium's
 *   guest: it brings a memory of its own, which it reads with the card's own, and the card reads the guest's memory too, as one it
 *   called in itself). Its records are its own memory's, as a separate persona's (memoryOf); what each unit reads is memoriesRead.
 * - T132 (its part "unconsciously, from outside, by language"): the card's condition (`when`) may also name the languages of the
 *   conversation (a multilingual mind: the persona comes when the chat's language is one of them), the Character's own views
 *   (gestalts it learnt in its nights and named itself: the persona comes, unconsciously, when one of them leads the views mixed into
 *   its reply), or say it comes when it is called (`called`: someone else in the chat says its name, from outside). One brought by
 *   a language or a view goes back as one its topic brought (when no condition holds any more); one called goes back as one it
 *   brought itself (when it answers in another chat); one that stays, does not.
 */
import type { CognitionOverrides, ConsultEntry } from "./cognition.ts";
import { topicKey } from "./perception.ts";
import type { PersonaCard, PersonaMemory } from "./card-rules.ts";
export { validatedPersonas, type PersonaCard, type PersonaMemory } from "./card-rules.ts"; // T132 (R13): the one rule, shared with Heaven's Door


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
    /** T132: the conversation languages (BCP 47; its primary language matches) and the names of its views that bring it to the front, and whether being called does. */
    whenLanguages: string[];
    whenViews: string[];
    whenCalled: boolean;
    /** 0.9.42.1.2: whether it stays in front until another comes (the card's own unit: true, it is where the others go back to). */
    stays: boolean;
    /** T132: its kind of memory (the card's own unit: shared, it is the card's memory). */
    memory: PersonaMemory;
};

/** What a Character's settings give a persona: its ID, name, type, AI model and cognition, and the personas its card lists. */
export type PersonaHolder = { id: string; name: string; sex?: string; model: string; cognition?: CognitionOverrides; personas?: PersonaCard[] };

/** The units of a Character's mind: the card itself first, then each persona of its card, with what it does not write from the card. */
export function personaUnits(holder: PersonaHolder): PersonaUnit[] {
    const card: PersonaUnit = { id: holder.id, name: holder.name, description: null, topics: [], model: holder.model, consultModels: holder.cognition?.consultModels, when: [],
        whenLanguages: [], whenViews: [], whenCalled: false, stays: true, memory: "shared" };
    return [card, ...(holder.personas ?? []).map((persona) => ({
        id: persona.id,
        name: persona.name,
        description: persona.description,
        topics: persona.topics ?? [],
        model: persona.model ?? card.model,
        consultModels: persona.consultModels ?? card.consultModels,
        when: persona.when?.topics ?? [], // absent: no condition (validatedPersona checked it)
        whenLanguages: persona.when?.languages ?? [],
        whenViews: persona.when?.views ?? [],
        whenCalled: persona.when?.called === true,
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
    return unit && unit.memory !== "shared" ? unit.id : holder.id;
}
/**
 * T132: the memories the unit `personaId` reads (undefined: the card's own memory): a separate persona its own alone; a one-way or an
 * external one its own and the card's; the card and a shared persona the card's and every external persona's (a guest it called in).
 */
export function memoriesRead(holder: PersonaHolder, personaId: string | undefined): Array<string | undefined> {
    const units = personaUnits(holder);
    const unit = personaId === undefined ? undefined : units.find((item) => item.id === personaId);
    if (unit && unit.id !== holder.id && unit.memory !== "shared") return unit.memory === "separate" ? [unit.id] : [unit.id, undefined];
    return [undefined, ...units.filter((item) => item.id !== holder.id && item.memory === "external").map((item) => item.id)];
}
/**
 * T132 (R27): the memories of their own the card lists now: the IDs of its personas that are not shared. A memory a stored row names
 * that is not one of them (the card no longer lists its persona, or made it shared) is the card's own again, as a record of such a
 * persona is (memoryOf): nothing it remembered stops being recalled.
 */
export function liveMemories(holder: PersonaHolder): string[] {
    return personaUnits(holder).filter((item) => item.id !== holder.id && item.memory !== "shared").map((item) => item.id);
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

/**
 * 0.9.42.1.2: how the unit in front came there: by its card's condition (the topic in front then) or by the Character's own choice (in
 * that chat). T132: or by the chat's language, by a view of its own leading its reply (unconsciously), or called by someone in that chat.
 */
export type FrontCause = { unitId: string; by: "condition"; topic: string } | { unitId: string; by: "self"; chatId: string }
    | { unitId: string; by: "language"; language: string } | { unitId: string; by: "view"; view: string }
    | { unitId: string; by: "called"; chatId: string; caller: string };
/** T132: the causes that go back when no condition holds any more (frontAfterPerception). */
const BY_CONDITION: ReadonlyArray<FrontCause["by"]> = ["condition", "language", "view"];
/** T132: what is in front of the Character as it replies: the topic it named (T47), the chat's language, the view leading its reply. */
export type ReplyNow = { topic?: string; language?: string; view?: string };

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
export function frontAfterPerception(holder: PersonaHolder, now: string | ReplyNow): boolean {
    const { topic, language, view } = typeof now === "string" ? { topic: now } : now;
    if (!topicKey(topic ?? "") && !language && !topicKey(view ?? "")) return false;
    const cause = conditionCause(personaUnits(holder).slice(1), { topic, language, view });
    if (cause) return cause.unitId === personaInFront(holder).id ? false : bringForward(holder, cause);
    return conditionEnded(fronts.get(holder.id), topic) && !personaInFront(holder).stays ? bringForward(holder, null) : false;
}

/**
 * T132: whether the condition that brought the unit in front no longer holds. A reply that named no topic (T47 perceived none) says
 * nothing of the topic that brought a unit: it stays for now, as before T132's languages and views.
 */
function conditionEnded(before: FrontCause | undefined, topic: string | undefined): boolean {
    if (!before || !BY_CONDITION.includes(before.by)) return false;
    return before.by !== "condition" || topicKey(topic ?? "") !== ""; // a topic it named, not another one: the topic's condition ended
}

/** T132: the first unit (in the card's order) whose condition holds now, with how: its topic, then the chat's language, then its view. */
function conditionCause(units: readonly PersonaUnit[], now: ReplyNow): FrontCause | null {
    const topic = topicKey(now.topic ?? ""), view = topicKey(now.view ?? "");
    const primary = (tag: string): string => tag.toLowerCase().split("-")[0]!;
    for (const unit of units) {
        if (topic && unit.when.some((name) => topicKey(name) === topic)) return { unitId: unit.id, by: "condition", topic: now.topic! };
        if (now.language && unit.whenLanguages.some((tag) => primary(tag) === primary(now.language!))) return { unitId: unit.id, by: "language", language: now.language };
        if (view && unit.whenViews.some((name) => topicKey(name) === view)) return { unitId: unit.id, by: "view", view: now.view! };
    }
    return null;
}

/**
 * T132 (from outside): someone else in `chatId` (`caller`) said `text`: a unit its card says comes when called, whose name the text
 * says (as a word, letter case aside), comes to the front, as one called there. True when the unit in front changed.
 */
export function frontCalled(holder: PersonaHolder, text: string, caller: string, chatId: string): boolean {
    const said = text.toLowerCase();
    const unit = personaUnits(holder).slice(1).find((item) => item.whenCalled && nameSaid(said, item.name.toLowerCase()));
    return unit && unit.id !== personaInFront(holder).id ? bringForward(holder, { unitId: unit.id, by: "called", chatId, caller }) : false;
}
/** Whether `name` stands in `text` as a word (not inside a longer word of Latin letters or digits). */
function nameSaid(text: string, name: string): boolean {
    for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
        const before = text.slice(0, at).at(-1) ?? " ", after = text[at + name.length] ?? " ";
        // a name in a script written without spaces (such as Japanese) stands anywhere; a Latin one between other letters does not
        if ((!/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after)) || /(?=\p{L})\P{Script=Latin}/u.test(name)) return true;
    }
    return false;
}
/** T132: whether a unit of the card comes when called (frontCalled is worth reading the chat for). */
export function comesWhenCalled(holder: PersonaHolder): boolean {
    return personaUnits(holder).some((unit) => unit.whenCalled);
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
    return (cause?.by === "self" || cause?.by === "called") && cause.chatId !== chatId && !personaInFront(holder).stays ? bringForward(holder, null) : false;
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
