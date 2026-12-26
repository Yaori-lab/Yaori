import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { replaceFileDurableSync } from "./durable-file.ts";
import { storedJson, storedObject } from "./stored-file.ts";
import { requiredStoredObject, requiredStoredText } from "./stored-object.ts";
import { docsDir } from "./install-layout.ts";
import { PRODUCT_LANGUAGES } from "./product-languages.ts";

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
 *   it), so Akane Chat records only which languages it has offered and the Concierge Counter it created.
 * - The Concierge Counter: a group of all the Concierges, created (once) when there are two, with the USER active then as
 *   its creator. Each Concierge is invited and decides by itself whether to join; one added later is invited too.
 * - An update (Deploy) replaces each offered Concierge's guide and roadmap with the new release's (deploy.js); its
 *   memories, description and settings stay.
 *
 * v0.8.14.8: the Butler, a second default Character, offered the same way (one per language, the
 * English one and the one of the screen language). The user chooses whom to talk with. v0.8.15.0: they join the
 * Concierge Counter (no group of their own). Its card and picture are assets/butler/<locale>/.
 * v0.8.15.0: the Butler has the Concierge's role (it shows the user how to use Yaori), so it is
 * an AI with the Concierge's settings and the same guide (docs/<locale>/); that it is a
 * male butler is in its card description (it plays one). Deploy gives it the new guide like a Concierge.
 */
// v0.8.15.43: one Concierge and Butler per UI language. The Japanese dialects and Traditional
// Chinese (Hong Kong) are no longer UI languages: a dialect or regional variety is how the Character speaks, chosen as
// the chat's conversation language ({{speech_language}} in independent-character-source/src/speech-language.ts).
// T291: the product's languages (product-languages.ts), sorted; the picture of a language that has none of its own yet is a copy
// of the English one (assets/<kind>/<locale>/image.png; replacing the file is enough).
export const CONCIERGE_LOCALES: readonly string[] = Object.freeze([...PRODUCT_LANGUAGES].sort());
export const DEFAULT_CONCIERGE_LOCALE = "en";
export const CONCIERGE_COUNTER_TITLE = "Concierge Counter";
export const CONCIERGE_COUNTER_MESSAGE = "The Concierge Counter: the Concierges and Butlers of every language help the user here together.";
export const conciergeId = (locale: string): string => `concierge-${locale}`;

export type ConciergeMaterial = { name: string; description: string; firstMes: string; guide: string; roadmap: string; image: Buffer | null };
/** v0.8.15.0: the IDs of the two RAG documents of a Concierge or Butler (Deploy refreshes them by these IDs). */
export const GUIDE_RAG_ID = "akanechat-user-guide";
export const ROADMAP_RAG_ID = "akanechat-roadmap";
export const butlerId = (locale: string): string => `butler-${locale}`;
export type ButlerMaterial = ConciergeMaterial;
// v0.8.19.48: counter.users: the USERs already put in the Counter (each once; one who leaves it is not put back)
export type ConciergeState = { version: 1; offered: Record<string, { instanceId: string; at: string }>; counter?: { groupId: string; at: string; invited: string[]; users?: string[] } };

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
    const image = path.join(dir, "image.png");
    return {
        name: (card.name as string).trim(), description: card.description as string, firstMes: card.firstMes as string,
        ...guideDocuments(installRoot, locale),
        image: existsSync(image) ? readFileSync(image) : null,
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
    const image = path.join(dir, "image.png");
    return {
        name: (card.name as string).trim(), description: card.description as string, firstMes: card.firstMes as string,
        ...guideDocuments(installRoot, locale), // the Concierge's guide of the same language
        image: existsSync(image) ? readFileSync(image) : null,
    };
}
/** A Butler's creation request: the Concierge's (an AI with the guide), under its own ID, name, card and picture. */
export function butlerCreationInput(locale: string, material: ButlerMaterial): Record<string, unknown> {
    return { ...conciergeCreationInput(locale, material), id: butlerId(locale) };
}

/**
 * v0.8.15.19 (B16, no silent reset): no file yet is "nothing offered"; a file of another shape is an error naming it
 * (before, it was silently read as empty and the Counter group could be made twice).
 */
export function readConciergeState(file: string): ConciergeState {
    // v0.8.20.13 (R10): through the one entry (null only when there is no file); and in units of meaning (it was one function of 21)
    const raw = storedJson(file, storedObject) as Partial<ConciergeState> | null;
    if (raw === null) return { version: 1, offered: {} };
    const invalid = (what: string) => new Error(`${file}: ${what}.`);
    if (raw.version !== 1) throw invalid("not a version 1 state with offered");
    const offered = storedOffered(raw.offered, invalid);
    return raw.counter === undefined ? { version: 1, offered } : { version: 1, offered, counter: storedCounter(raw.counter, invalid) };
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
/** The Concierge Counter, as the record holds it: its group, the time, the Characters invited and (v0.8.19.48) the USERs put in. */
function storedCounter(value: unknown, invalid: (what: string) => Error): NonNullable<ConciergeState["counter"]> {
    const counter = value as Partial<NonNullable<ConciergeState["counter"]>> | null;
    if (!counter || typeof counter.groupId !== "string" || typeof counter.at !== "string" || !Array.isArray(counter.invited) || !counter.invited.every((id) => typeof id === "string")) {
        throw invalid("counter needs groupId, at and invited (a list of IDs)");
    }
    if (counter.users !== undefined && (!Array.isArray(counter.users) || !counter.users.every((id) => typeof id === "string"))) throw invalid("counter.users must be a list of USER IDs");
    return { groupId: counter.groupId, at: counter.at, invited: [...counter.invited], ...(counter.users ? { users: [...counter.users] } : {}) };
}

/**
 * v0.8.19.48 (the Concierge, the Butler and the Concierge Counter are for every USER; their producer was the USER active when they were made, so only that USER saw their chats): the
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
export function writeConciergeState(file: string, state: ConciergeState): void {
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
        id: conciergeId(locale), name: material.name, birthDate: "", sex: "ai",
        description: material.description, firstMes: material.firstMes,
        // The default AI model. v0.8.14.5: Web Search on, so that what the guide does not cover is
        // looked up and answered only with sure, current information and its sources.
        // v0.8.14.6: with Complete Memory ON, which an AI otherwise starts without.
        // v0.8.15.0: the User Guide and Roadmap are RAG documents put in every time (no longer the
        // card's system_prompt, which stays the user's).
        settings: { webSearch: true, cognition: { jsonlDirectAccess: true } },
        rag: [
            { id: GUIDE_RAG_ID, name: "USER-GUIDE.md", mode: "always", content: material.guide },
            { id: ROADMAP_RAG_ID, name: "ROADMAP.md", mode: "always", content: material.roadmap },
        ],
        ...(material.image ? { image: material.image.toString("base64") } : {}),
    };
}

/** v0.8.18.2: `created` is Gold Experience's answer (instanceId, started, startError); `problems` its reasons. */
export type CreationResult = { ok: true; created?: Record<string, unknown> } | { ok: false; status: number; codes: string[]; error: string; problems?: Array<{ code: string; params?: Record<string, unknown> }> };
export type ConciergeGroup = { id: string; members: string[]; userIds?: string[]; invitations?: Array<{ inviteeId: string }> };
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
    groups(): ConciergeGroup[];
    /** A new group by the USER active now (its creator), inviting these Characters. */
    createGroup(title: string, members: string[], message: string): { id: string };
    /** Invites more Characters to an existing group (its other people are kept). */
    inviteToGroup(groupId: string, members: string[]): void;
    /** v0.8.19.48: every USER (their IDs), and putting USERs in a group at once (no invitation). Without them, USERs are not added. */
    users?(): string[];
    addUsersToGroup?(groupId: string, userIds: string[]): void;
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
type EnsureResult = { created: string[]; counter: "created" | "invited" | null };

/**
 * v0.8.15.0: the Concierges, then the Butlers (with their own record, butlerDeps.stateFile), and
 * one Concierge Counter for them all (recorded with the Concierges). Who answers there first (a Butler for a woman, a
 * Concierge otherwise) is in their cards.
 */
export async function ensureDefaultCharacters(deps: ConciergeDeps, butlerDeps?: ConciergeDeps): Promise<EnsureResult> {
    const result: EnsureResult = { created: [], counter: null };
    if (!deps.hasLlm()) return result;
    const now = () => (deps.now?.() ?? new Date()).toISOString();
    const report = deps.error ?? ((line: string) => console.error(line));
    const offered: string[] = [];
    for (const [kind, kindDeps] of [[CONCIERGE_KIND, deps], ...(butlerDeps ? [[BUTLER_KIND, butlerDeps]] : [])] as Array<[DefaultCharacterKind, ConciergeDeps]>) {
        offered.push(...await offerDefaultCharacters(kind, kindDeps, result, now, report));
    }
    const state = readConciergeState(deps.stateFile);
    const registered = new Set(deps.registeredIds());
    const members = offered.filter((id) => registered.has(id));
    if (!state.counter) {
        if (members.length >= 2 && createConciergeCounter(deps, state, members, now, report)) result.counter = "created";
    } else if (inviteToConciergeCounter(deps, state, state.counter, members, report)) result.counter = "invited";
    if (state.counter) putUsersInConciergeCounter(deps, state, state.counter, report);
    return result;
}

/**
 * Offers one kind's Characters for the languages wanted and not yet offered (each language once), recording each
 * offered one; the IDs of all the offered ones of this kind are returned. Gold Experience busy or not reachable: the
 * remaining languages wait for the next time.
 */
async function offerDefaultCharacters(kind: DefaultCharacterKind, kindDeps: ConciergeDeps, result: EnsureResult, now: () => string, report: (line: string) => void): Promise<string[]> {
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
    return Object.values(kindState.offered).map((entry) => entry.instanceId);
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

/** Creates the Concierge Counter with these members and records it; false (reported) when it could not be created. */
function createConciergeCounter(deps: ConciergeDeps, state: ConciergeState, members: string[], now: () => string, report: (line: string) => void): boolean {
    try {
        const group = deps.createGroup(CONCIERGE_COUNTER_TITLE, members, CONCIERGE_COUNTER_MESSAGE);
        state.counter = { groupId: group.id, at: now(), invited: [...members] };
        writeConciergeState(deps.stateFile, state);
        return true;
    } catch (error) { report(`[Concierge] the ${CONCIERGE_COUNTER_TITLE} could not be created: ${error instanceof Error ? error.message : String(error)}`); return false; }
}

/**
 * Invites to the Concierge Counter the members it has not known; true when some were invited (and recorded).
 * Deleted by the user: it is not created again. Each one is invited once (one the user took out of the group, or
 * one that declined, is not invited again).
 */
function inviteToConciergeCounter(deps: ConciergeDeps, state: ConciergeState, counter: NonNullable<ConciergeState["counter"]>, members: string[], report: (line: string) => void): boolean {
    const group = deps.groups().find((item) => item.id === counter.groupId);
    if (!group) return false;
    const known = new Set([...counter.invited, ...group.members, ...(group.invitations ?? []).map((invitation) => invitation.inviteeId)]);
    const missing = members.filter((id) => !known.has(id));
    if (!missing.length) return false;
    try {
        deps.inviteToGroup(group.id, missing);
        counter.invited = [...counter.invited, ...missing];
        writeConciergeState(deps.stateFile, state);
        return true;
    }
    catch (error) { report(`[Concierge] the ${CONCIERGE_COUNTER_TITLE} could not invite ${missing.join(", ")}: ${error instanceof Error ? error.message : String(error)}`); return false; }
}

/**
 * v0.8.19.48 (the Concierge Counter is for every USER; it had only the USER active when it was made): each USER is
 * put in it once, at once (a USER is not invited); one who leaves it is not put back. A Counter the user deleted stays deleted.
 */
function putUsersInConciergeCounter(deps: ConciergeDeps, state: ConciergeState, counter: NonNullable<ConciergeState["counter"]>, report: (line: string) => void): void {
    if (!deps.users || !deps.addUsersToGroup) return;
    const group = deps.groups().find((item) => item.id === counter.groupId);
    if (!group) return;
    const done = counter.users ?? [], fresh = deps.users().filter((id) => !done.includes(id));
    const missing = fresh.filter((id) => !(group.userIds ?? []).includes(id));
    try {
        if (missing.length) deps.addUsersToGroup(group.id, missing);
        if (fresh.length) { counter.users = [...done, ...fresh]; writeConciergeState(deps.stateFile, state); }
    } catch (error) { report(`[Concierge] the ${CONCIERGE_COUNTER_TITLE} could not take in ${missing.join(", ")}: ${error instanceof Error ? error.message : String(error)}`); }
}
