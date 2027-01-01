import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { replaceFileDurableSync } from "./durable-file.ts";
import { storedJson, storedObject } from "./stored-file.ts";
import { requiredStoredObject, requiredStoredText } from "./stored-object.ts";
import { docsDir } from "./install-layout.ts";
import { PRODUCT_LANGUAGES } from "./product-languages.ts";
import { decodeJpeg } from "./jpeg-image.ts";
import { encodePng } from "./png-image.ts";

/**
 * v0.8.14.0: the Concierge, a Character that shows the user how to use Yaori.
 *
 * - One Concierge per screen language, prepared for all the product's languages (assets/concierge/<locale>/):
 *   concierge.json (its name, "Concierge" in that language; its role, the card description the user may rewrite; its
 *   first greeting). The User Guide and Roadmap translated beforehand (cheap models would mislead people if they
 *   translated while explaining) are the product's own (v0.8.23.5: docs/<locale>/ of the installation, no copy).
 *   v0.8.15.0: the guide and roadmap are RAG documents put in every time (rag.ts).
 * - The English Concierge is the default; the Concierge of the screen language is added when the user comes back to the
 *   talk list after changing the language. Nothing is shown or asked: they simply appear in the talk list.
 *   v0.8.18.0: made once the first LLM has decided the default AI model, in the screen language
 *   only; no English one when the screen is not English (wantedConciergeLocales).
 * - A Concierge is an ordinary Character created by Gold Experience (the same path as "Add character"); it keeps its
 *   own memories. A language whose Concierge was offered once is never offered again (the user removes one by banning
 *   it), so Akane Chat records only which languages it has offered.
 * - T168: no group is made for them (until T168 a "Concierge Counter" group of them all was made once there were two, and
 *   those added later were invited to it). The user talks with one in its own chat, or invites them to a group like any
 *   Character; who answers there is in their cards. A group made before stays as the user left it.
 * - An update (Deploy) replaces each offered Concierge's guide and roadmap with the new release's (deploy.js); its
 *   memories, description and settings stay.
 *
 * v0.8.14.8: the Butler, a second default Character, offered the same way (one per language, the
 * English one and the one of the screen language). The user chooses whom to talk with. Its card and picture are
 * assets/butler/<locale>/. T168: they look like Yaori's mascots (both named Yaori Ai; their names say the
 * work in brackets, in every language), and an update gives the ones still as shipped the new picture, name and words (deploy/guide-looks.js).
 * v0.8.15.0: the Butler has the Concierge's role (it shows the user how to use Yaori), so it is
 * made like the Concierge, with the same guide (docs/<locale>/); that it is a
 * male butler is in its card description. Deploy gives it the new guide like a Concierge.
 * T340: both are made Synthetic, with what any new Character starts with (conciergeCreationInput). One made an AI by an
 * earlier release stays an AI (the user may make it Synthetic in Heaven's Door); everything here and in Deploy finds them by
 * their records (data/concierges.json, butlers.json), whatever their type.
 */
// v0.8.15.43: one Concierge and Butler per UI language. The Japanese dialects and Traditional
// Chinese (Hong Kong) are no longer UI languages: a dialect or regional variety is how the Character speaks, chosen as
// the chat's conversation language ({{speech_language}} in independent-character-source/src/speech-language.ts).
// T291: the product's languages (product-languages.ts), sorted; each has a picture of its own (assets/<kind>/<locale>/image.jpg, T168).
export const CONCIERGE_LOCALES: readonly string[] = Object.freeze([...PRODUCT_LANGUAGES].sort());
export const DEFAULT_CONCIERGE_LOCALE = "en";
export const conciergeId = (locale: string): string => `concierge-${locale}`;

export type ConciergeMaterial = { name: string; description: string; firstMes: string; guide: string; roadmap: string; image: Buffer | null };
/** v0.8.15.0: the IDs of the two RAG documents of a Concierge or Butler (Deploy refreshes them by these IDs). */
export const GUIDE_RAG_ID = "akanechat-user-guide";
export const ROADMAP_RAG_ID = "akanechat-roadmap";
const butlerId = (locale: string): string => `butler-${locale}`;
export type ButlerMaterial = ConciergeMaterial;
// T168: the record holds the languages offered (`offered`) and nothing more
export type ConciergeState = { version: 1; offered: Record<string, { instanceId: string; at: string }> };

// v0.8.20.13 (R10): the cards, the guides and the records are read through the one entry (stored-object.ts); one that is not there is an error naming it
const text = requiredStoredText;

/**
 * The User Guide and Roadmap a language's Concierge and Butler guide by: the product's own documents of that language
 * (v0.8.23.5: <installRoot>/docs/<locale>/, install-layout.ts docsDir; no copy under assets). One that is not there is an
 * error naming it.
 */
export function guideDocuments(installRoot: string, locale: string): { guide: string; roadmap: string } {
    const dir = docsDir(installRoot, locale);
    return { guide: text(path.join(dir, "USER-GUIDE.md")), roadmap: text(path.join(dir, "ROADMAP.md")) };
}


/**
 * T168: the picture of a language's Concierge or Butler as the PNG its card takes, or null when the release has none. The release
 * ships it as a JPEG (assets/<kind>/<locale>/image.jpg, quality 90, 621px square: the product is that much smaller)
 * and it becomes a PNG here with Akane Chat's own decoder and encoder (jpeg-image.ts, png-image.ts), with no screen open;
 * Deploy's migration makes it the same way (deploy/guide-looks.js runs this function of the release).
 */
export function guidePicture(dir: string): Buffer | null {
    const file = path.join(dir, "image.jpg");
    if (!existsSync(file)) return null;
    try { return encodePng(decodeJpeg(readFileSync(file))); }
    catch (error) { throw new Error(`${file}: ${error instanceof Error ? error.message : String(error)}`); }
}

/** What a language's Concierge is made of (throws when this release lacks it). */
export function conciergeMaterial(assetsDir: string, locale: string, installRoot: string): ConciergeMaterial {
    if (!CONCIERGE_LOCALES.includes(locale)) throw new Error(`No Concierge for ${locale}.`);
    const dir = path.join(assetsDir, locale);
    const card = requiredStoredObject(path.join(dir, "concierge.json"));
    for (const key of ["name", "description", "firstMes"]) {
        if (typeof card[key] !== "string" || !(card[key] as string).trim()) throw new Error(`Concierge ${locale}: concierge.json has no ${key}.`);
    }
    // v0.8.15.43: "guideLocale" (v0.8.15.15, the Japanese dialects' pointer to the Japanese guide) is gone with the dialect UI languages
    if (card.guideLocale !== undefined) throw new Error(`Concierge ${locale}: concierge.json has guideLocale, which v0.8.15.43 no longer supports.`);
    return {
        name: (card.name as string).trim(), description: card.description as string, firstMes: card.firstMes as string,
        ...guideDocuments(installRoot, locale),
        image: guidePicture(dir),
    };
}

/** What a language's Butler is made of (throws when this release lacks it). */
export function butlerMaterial(assetsDir: string, locale: string, installRoot: string): ButlerMaterial {
    if (!CONCIERGE_LOCALES.includes(locale)) throw new Error(`No Butler for ${locale}.`);
    const dir = path.join(assetsDir, locale);
    const card = requiredStoredObject(path.join(dir, "butler.json"));
    for (const key of ["name", "description", "firstMes"]) {
        if (typeof card[key] !== "string" || !(card[key] as string).trim()) throw new Error(`Butler ${locale}: butler.json has no ${key}.`);
    }
    return {
        name: (card.name as string).trim(), description: card.description as string, firstMes: card.firstMes as string,
        ...guideDocuments(installRoot, locale), // the Concierge's guide of the same language
        image: guidePicture(dir),
    };
}
/** A Butler's creation request: the Concierge's (a Synthetic with the guide), under its own ID, name, card and picture. */
export function butlerCreationInput(locale: string, material: ButlerMaterial): Record<string, unknown> {
    return { ...conciergeCreationInput(locale, material), id: butlerId(locale) };
}

/**
 * v0.8.15.19 (B16, no silent reset): no file yet is "nothing offered"; a file of another shape is an error naming it
 * (before, it was silently read as empty and a Concierge could be offered twice).
 */
export function readConciergeState(file: string): ConciergeState {
    // v0.8.20.13 (R10): through the one entry (null only when there is no file); and in units of meaning (it was one function of 21)
    const raw = storedJson(file, storedObject) as Partial<ConciergeState> | null;
    if (raw === null) return { version: 1, offered: {} };
    const invalid = (what: string) => new Error(`${file}: ${what}.`);
    if (raw.version !== 1) throw invalid("not a version 1 state with offered");
    // T168 (R10): the record is version and offered only; another key is another shape
    const other = Object.keys(raw).filter((key) => key !== "version" && key !== "offered");
    if (other.length) throw invalid(`not this version's shape (${other.join(", ")})`);
    const offered = storedOffered(raw.offered, invalid);
    return { version: 1, offered };
}
/** The languages offered, as the record holds them: each with its Character's ID and the time. */
function storedOffered(value: unknown, invalid: (what: string) => Error): ConciergeState["offered"] {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw invalid("not a version 1 state with offered");
    const offered: ConciergeState["offered"] = {};
    for (const [locale, entry] of Object.entries(value as ConciergeState["offered"])) {
        if (!entry || typeof entry.instanceId !== "string" || typeof entry.at !== "string") throw invalid(`offered.${locale} has no instanceId / at`);
        offered[locale] = { instanceId: entry.instanceId, at: entry.at };
    }
    return offered;
}
/**
 * v0.8.19.48 (the Concierge and the Butler are for every USER; their producer was the USER active when they were made, so only that USER saw their chats): the
 * Concierges and Butlers offered (data/concierges.json and data/butlers.json). Their individual chats are every USER's
 * (chats.ts), and being their producer does not stop a USER from being deleted (config.ts deleteUser). A record that cannot
 * be read is left out (logged once until it changes).
 */
let sharedReadProblem = "";
export function sharedDefaultCharacterIds(files: readonly string[] = [path.resolve("data", "concierges.json"), path.resolve("data", "butlers.json")]): Set<string> {
    const ids = new Set<string>(), problems: string[] = [];
    for (const file of files) {
        try { for (const entry of Object.values(readConciergeState(file).offered)) ids.add(entry.instanceId); }
        catch (error) { problems.push(error instanceof Error ? error.message : String(error)); }
    }
    const problem = problems.join(" / ");
    if (problem && problem !== sharedReadProblem) console.error(`[Concierge] the Concierges and Butlers cannot be read: ${problem}`);
    sharedReadProblem = problem;
    return ids;
}
function writeConciergeState(file: string, state: ConciergeState): void {
    mkdirSync(path.dirname(file), { recursive: true });
    replaceFileDurableSync(file, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

/**
 * The languages whose Concierge (and Butler) should be there. v0.8.18.0 (when the UI language is not English, the English Concierge and Butler are not made): the screen language only (English when it has none); until
 * 0.8.17.6, English always and the screen language. One the user has (an earlier English one) stays.
 */
export function wantedConciergeLocales(uiLocale: string): string[] {
    return CONCIERGE_LOCALES.includes(uiLocale) ? [uiLocale] : [DEFAULT_CONCIERGE_LOCALE];
}

/** The creation request sent to Gold Experience (POST /api/characters). */
export function conciergeCreationInput(locale: string, material: ConciergeMaterial): Record<string, unknown> {
    return {
        // T340: a Synthetic (until then an AI), which has what Yaori's Characters have (interests, an acquired identity, memories).
        id: conciergeId(locale), name: material.name, birthDate: "", sex: "synthetic",
        description: material.description, firstMes: material.firstMes,
        // T340: Heaven's Door gives it the default AI model (new-character-settings.ts normalizeCreationSettings), as the form "Add a
        // Character" does. T348: what a new Character starts with, and in a group it answers with its one reply (no AI call before it
        // to decide whether to speak), for the fewest AI calls; the user may change it in Heaven's Door.
        // v0.8.15.0: the User Guide and Roadmap are RAG documents put in every time (no longer the
        // card's system_prompt, which stays the user's).
        settings: { cognition: { jsonlDirectAccess: true, groupDirectReply: true } },
        rag: [
            { id: GUIDE_RAG_ID, name: "USER-GUIDE.md", mode: "always", content: material.guide },
            { id: ROADMAP_RAG_ID, name: "ROADMAP.md", mode: "always", content: material.roadmap },
        ],
        ...(material.image ? { image: material.image.toString("base64") } : {}),
    };
}

/** v0.8.18.2: `created` is Gold Experience's answer (instanceId, started, startError); `problems` its reasons. */
export type CreationResult = { ok: true; created?: Record<string, unknown> } | { ok: false; status: number; codes: string[]; error: string; problems?: Array<{ code: string; params?: Record<string, unknown> }> };
export type ConciergeDeps = {
    stateFile: string;
    assetsDir: string;
    /** v0.8.23.5: the root of the installation, whose docs/<locale>/ hold the User Guide and Roadmap (install-layout.ts). */
    installRoot: string;
    uiLocale(): string;
    /**
     * There is an LLM to talk with (v0.8.18.0: an API key or a local LLM with its URL; until 0.8.17.6 an API key only). Before
     * that nothing is added: the default LLM is decided by the first one (server.ts adoptFirstDefaultModel), which then asks.
     */
    hasLlm(): boolean;
    registeredIds(): string[];
    /** v0.8.19.1: Heaven's Door's creation API (askGoldExperience until v0.8.19.0). */
    askCreation(input: Record<string, unknown>): Promise<CreationResult>;
    now?(): Date;
    error?(line: string): void;
};

/** One kind of default Character: how it is named and made. */
export type DefaultCharacterKind = {
    tag: string;
    label: string;
    idOf(locale: string): string;
    input(assetsDir: string, locale: string, installRoot: string): Record<string, unknown>;
};
export const CONCIERGE_KIND: DefaultCharacterKind = {
    tag: "[Concierge]", label: "Concierge", idOf: conciergeId,
    input: (assetsDir, locale, installRoot) => conciergeCreationInput(locale, conciergeMaterial(assetsDir, locale, installRoot)),
};
export const BUTLER_KIND: DefaultCharacterKind = {
    tag: "[Butler]", label: "Butler", idOf: butlerId,
    input: (assetsDir, locale, installRoot) => butlerCreationInput(locale, butlerMaterial(assetsDir, locale, installRoot)),
};
type EnsureResult = { created: string[] };

/**
 * v0.8.15.0: the Concierges, then the Butlers (with their own record, butlerDeps.stateFile). T168: no group is made for them
 * (see the head of this file); when the user puts several in one group, who answers first is in their cards.
 */
export async function ensureDefaultCharacters(deps: ConciergeDeps, butlerDeps?: ConciergeDeps): Promise<EnsureResult> {
    const result: EnsureResult = { created: [] };
    if (!deps.hasLlm()) return result;
    const now = () => (deps.now?.() ?? new Date()).toISOString();
    const report = deps.error ?? ((line: string) => console.error(line));
    for (const [kind, kindDeps] of [[CONCIERGE_KIND, deps], ...(butlerDeps ? [[BUTLER_KIND, butlerDeps]] : [])] as Array<[DefaultCharacterKind, ConciergeDeps]>) {
        await offerDefaultCharacters(kind, kindDeps, result, now, report);
    }
    return result;
}

/** T346: the ids of the Concierge and the Butler the list of chats has, or will have once they are made: not one the user has BANned. */
export function defaultCharactersWaitedFor(kinds: ReadonlyArray<readonly [DefaultCharacterKind, ConciergeDeps]>, registered: readonly string[]): string[] {
    return kinds.flatMap(([kind, deps]) => {
        const { offered } = readConciergeState(deps.stateFile);
        return wantedConciergeLocales(deps.uiLocale()).flatMap((locale) => {
            const made = offered[locale]?.instanceId;
            return made === undefined ? [kind.idOf(locale)] : registered.filter((id) => id === made);
        });
    });
}

/**
 * Offers one kind's Characters for the languages wanted and not yet offered (each language once), recording each
 * offered one. Gold Experience busy or not reachable: the
 * remaining languages wait for the next time.
 */
async function offerDefaultCharacters(kind: DefaultCharacterKind, kindDeps: ConciergeDeps, result: EnsureResult, now: () => string, report: (line: string) => void): Promise<void> {
    const kindState = readConciergeState(kindDeps.stateFile);
    for (const locale of wantedConciergeLocales(kindDeps.uiLocale())) {
        if (kindState.offered[locale]) continue;
        const id = kind.idOf(locale);
        const outcome = await addDefaultCharacter(kind, kindDeps, locale, id, report);
        if (outcome === "skip") continue;
        if (outcome === "stop") break;
        if (outcome === "created") result.created.push(id);
        kindState.offered[locale] = { instanceId: id, at: now() };
        writeConciergeState(kindDeps.stateFile, kindState);
    }
}

/**
 * Has one default Character made unless one with its ID is there: "present" (already there, or made before: idInUse),
 * "created", "skip" (its card could not be read: not offered, reported) or "stop" (the creation failed: reported).
 */
async function addDefaultCharacter(kind: DefaultCharacterKind, kindDeps: ConciergeDeps, locale: string, id: string, report: (line: string) => void): Promise<"present" | "created" | "skip" | "stop"> {
    if (kindDeps.registeredIds().some((registered) => registered.toLowerCase() === id.toLowerCase())) return "present";
    let input: Record<string, unknown>;
    try { input = kind.input(kindDeps.assetsDir, locale, kindDeps.installRoot); }
    catch (error) { report(`${kind.tag} ${locale}: ${error instanceof Error ? error.message : String(error)}`); return "skip"; }
    const created = await kindDeps.askCreation(input);
    if (created.ok) return "created";
    if (created.status === 409 && created.codes.includes("idInUse")) return "present";
    report(`${kind.tag} ${locale}: the ${kind.label} could not be added (${created.status}): ${created.error}`);
    return "stop";
}
