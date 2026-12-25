/**
 * T132 (the screen of its personas): the personas of a Character's card (extensions.yaori.personas) as Heaven's Door edits them.
 * They are checked by the Character's own rule (card-rules.ts, the same file in both programs: R13), with the AI models of its
 * models.json as the Character checks them when it starts, so that a save the editor made never stops the Character. A persona's
 * AI model that the save changes is also one the Character can use now (the window offers only those); a model a persona already
 * had is kept while it is in models.json. What is written is the list as it was given (the editor keeps what it does not show,
 * such as a persona's voices, as written: R27).
 */
import { validatedPersonas } from "./card-rules.ts";

/** The personas to write: checked (an error names the persona and the field), in their order; an empty list is none. */
export function checkedPersonas(raw: unknown, character: { id: string; sex?: string }, models: { usable: ReadonlySet<string>; known: ReadonlySet<string> },
    before: ReadonlyArray<Record<string, unknown>>): Array<Record<string, unknown>> {
    if (!Array.isArray(raw)) throw new Error("personas must be a list.");
    validatedPersonas(raw, character, (id) => models.known.has(id), "extensions.yaori");
    raw.forEach((persona: Record<string, unknown>, index) => {
        const had = before.find((item) => item.id === persona.id)?.model;
        if (persona.model === undefined || persona.model === had || models.usable.has(persona.model as string)) return;
        throw new Error(`extensions.yaori.personas[${index}].model must be one of the AI models the Character can use.`);
    });
    return raw as Array<Record<string, unknown>>;
}
