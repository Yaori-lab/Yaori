/**
 * T165: [Add language] and [Translate the rest] (Settings, under [UI language]). The words of the screens are translated by the
 * default AI model into a UI language the user adds (T246: not into a product language, whose words come with it), and placed in the
 * user's data (ui-languages.ts: <uiLanguagesDir>/<code>/<the product folder of a bundle>/<code>.json), which an update does not
 * replace. Only the words of the bundles the screens read are translated (TRANSLATED_BUNDLES); each word is asked for once
 * however many bundles have it. A translation whose placeholders ({name} ...) are not the English word's is not placed: the
 * word stays English and the log says so in one line. The translation itself runs in IC-Source's folder
 * (independent-character-source/src/ui-translation-entry.ts), where the AI models and their keys are; one at a time.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { uiLanguagesDir } from "./install-layout.ts";
import { replaceFileDurableSync } from "./durable-file.ts";
import { requiredStoredJson, storedJson, storedShape } from "./stored-file.ts";
import { isLanguageCode, productUiLanguages, userUiLanguages, type UiLanguage } from "./ui-languages.ts";
import { startedProcessEnv } from "./console-windows.ts";

/** The folders (from the installation's root) of the word bundles the screens read; each has en.json. */
export const TRANSLATED_BUNDLES = [
    "servers/akane-chat/public/i18n",
    "servers/akane-chat/public/i18n/character-editor",
    "servers/d4c/public/i18n",
    "servers/heavens-door/public/i18n",
    "servers/heavens-door/public/i18n/character-editor",
    "servers/heavens-door/public/settings/i18n",
    "servers/heavens-door/public/create/i18n",
    "servers/local/setup/i18n",
] as const;

/** The language words are translated from. */
const SOURCE_LANGUAGE = "en";

export class UiTranslationError extends Error {
    readonly status: number;
    constructor(status: number, message: string) { super(message); this.status = status; }
}

/** Words of a bundle by their path ("talk.menu"). */
type Words = Map<string, string>;

/** The words of a bundle object, its nested objects flattened; anything but text or an object is not a bundle. */
function flatWords(object: Record<string, unknown>, prefix = "", into: Words = new Map()): Words {
    for (const [key, value] of Object.entries(object)) {
        const at = prefix ? `${prefix}.${key}` : key;
        if (typeof value === "string") into.set(at, value);
        else if (value && typeof value === "object" && !Array.isArray(value)) flatWords(value as Record<string, unknown>, at, into);
        else throw new Error(`"${at}" is not a word or a group of words`);
    }
    return into;
}

/** The bundle object of flattened words. */
function nestedWords(words: Words): Record<string, unknown> {
    const root: Record<string, unknown> = {};
    for (const [at, text] of words) {
        const keys = at.split(".");
        let node = root;
        for (const key of keys.slice(0, -1)) node = (node[key] ??= {}) as Record<string, unknown>;
        node[keys.at(-1)!] = text;
    }
    return root;
}

const wordsShape = (value: unknown): Words => {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not an object");
    return flatWords(value as Record<string, unknown>);
};

/** The file of a bundle in the user's folder of a language. */
function userBundleFileOf(root: string, code: string, bundle: string): string {
    return path.join(uiLanguagesDir(root), code, ...bundle.split("/"), `${code}.json`);
}

/** The placeholders of a word ({name}, {count} ...), in order. */
function placeholdersOf(text: string): string[] {
    return [...text.matchAll(/\{[^{}\s]*\}/gu)].map((match) => match[0]).sort();
}

/** Whether a translation has exactly the English word's placeholders. */
export function placeholdersMatch(english: string, translated: string): boolean {
    const wanted = placeholdersOf(english);
    const given = placeholdersOf(translated);
    return wanted.length === given.length && wanted.every((item, index) => item === given[index]);
}

/** One bundle of a translation: the words it has now for the language, and the English words it is still missing. */
export type BundlePlan = { bundle: string; has: Words; missing: Words };

/** The English words of the bundles the screens read (TRANSLATED_BUNDLES), by bundle: read once for every language they are compared with. */
export function englishWords(root: string): ReadonlyMap<string, Words> {
    return new Map(TRANSLATED_BUNDLES.map((bundle) => [bundle, requiredStoredJson(path.join(root, ...bundle.split("/"), `${SOURCE_LANGUAGE}.json`), wordsShape)]));
}

/** Whether a language's word stands for the English word: there, with the English word's placeholders (T246: an English word that changed them is asked for again). */
function standsFor(english: string, own: string | undefined): boolean {
    return own !== undefined && placeholdersMatch(english, own);
}

/** What a translation into `code` (a language the user added) has to ask for, bundle by bundle: the English words its file has not standing for them. */
export function translationPlan(root: string, code: string, english: ReadonlyMap<string, Words>): BundlePlan[] {
    return TRANSLATED_BUNDLES.map((bundle) => {
        const has = storedJson(userBundleFileOf(root, code, bundle), wordsShape) ?? new Map<string, string>();
        return { bundle, has, missing: new Map([...english.get(bundle)!].filter(([at, text]) => !standsFor(text, has.get(at)))) };
    });
}

/** T246: the languages the user added, each with the number of its words still English (what [Translate the rest] would ask for). */
export function uiLanguagesWithUntranslated(root: string): Array<UiLanguage & { untranslated: number }> {
    const languages = userUiLanguages(root);
    if (languages.length === 0) return [];
    const english = englishWords(root);
    return languages.map((language) => ({ ...language, untranslated: translationPlan(root, language.code, english).reduce((count, item) => count + item.missing.size, 0) }));
}

/** The English words of a plan, each once. */
export function textsOf(plan: readonly BundlePlan[]): string[] {
    return [...new Set(plan.flatMap((item) => [...item.missing.values()]))];
}

export type PlacedWords = { placed: number; kept: number; left: number };

/** The translations placed in the user's files (a word without one, or whose placeholders differ, stays English). */
export function placeTranslations(root: string, code: string, plan: readonly BundlePlan[], translations: ReadonlyMap<string, string>, log: (line: string) => void): PlacedWords {
    const counts: PlacedWords = { placed: 0, kept: 0, left: 0 };
    for (const { bundle, has, missing } of plan) {
        const words = new Map(has);
        let placedHere = 0;
        for (const [at, english] of missing) {
            const translated = translations.get(english);
            if (translated === undefined) { counts.left += 1; continue; }
            if (!placeholdersMatch(english, translated)) { counts.kept += 1; log(`[UI language] ${code}: ${bundle} ${at} stays English: the translation's placeholders are not ${JSON.stringify(placeholdersOf(english))}.`); continue; }
            words.set(at, translated);
            placedHere += 1;
        }
        counts.placed += placedHere;
        if (placedHere === 0) continue;
        const file = userBundleFileOf(root, code, bundle);
        mkdirSync(path.dirname(file), { recursive: true });
        replaceFileDurableSync(file, `${JSON.stringify(nestedWords(words), null, 2)}\n`);
    }
    return counts;
}

/** Writes a language's language.json. */
function writeLanguage(root: string, language: UiLanguage): UiLanguage {
    const file = path.join(uiLanguagesDir(root), language.code, "language.json");
    mkdirSync(path.dirname(file), { recursive: true });
    replaceFileDurableSync(file, `${JSON.stringify(language, null, 2)}\n`);
    return language;
}

/** The direction a language is written in (Intl's; left to right when it does not say). */
function directionOf(code: string): "ltr" | "rtl" {
    const locale = new Intl.Locale(code) as Intl.Locale & { textInfo?: { direction?: string }; getTextInfo?: () => { direction?: string } };
    return (locale.getTextInfo?.() ?? locale.textInfo)?.direction === "rtl" ? "rtl" : "ltr";
}

/** [Add language]: a new UI language of the user (its BCP 47 tag and its name); one already there is refused. */
export function addUiLanguage(root: string, input: { code?: unknown; name?: unknown }): UiLanguage {
    const name = typeof input.name === "string" ? input.name.replace(/\s+/gu, " ").trim() : "";
    if (!name) throw new UiTranslationError(400, "Write the language's name.");
    const written = typeof input.code === "string" ? input.code.trim() : "";
    if (!isLanguageCode(written)) throw new UiTranslationError(400, "The language code is not a BCP 47 language tag (e.g. nl, pt-BR, sr-Latn).");
    const code = Intl.getCanonicalLocales(written)[0]!;
    const product = productUiLanguages(root);
    const known = [...product.map((item) => item.code), ...userUiLanguages(root, product.map((item) => item.code)).map((item) => item.code)];
    if (known.some((item) => item.toLowerCase() === code.toLowerCase())) throw new UiTranslationError(409, `${code} is already a UI language.`);
    return writeLanguage(root, { code, name, dir: directionOf(code) });
}

/** [Translate the rest]: the language to translate into, one the user added (T246: a product language's words come with the product). */
export function languageToTranslate(root: string, code: string): UiLanguage {
    if (code === SOURCE_LANGUAGE) throw new UiTranslationError(400, "English is the language the words are translated from.");
    const product = productUiLanguages(root);
    if (product.some((item) => item.code === code)) throw new UiTranslationError(400, `${code} is a language of the product: its words come with it.`);
    const own = userUiLanguages(root, product.map((item) => item.code)).find((item) => item.code === code);
    if (!own) throw new UiTranslationError(404, `${code} is not a UI language.`);
    return own;
}

const answerShape = storedShape<{ translations: Record<string, string>; failedGroups: number }>({ translations: { "*": "string" }, failedGroups: "whole" });

export type UiTranslationState = { code: string; name: string; running: boolean; done: number; total: number; error?: string } & Partial<PlacedWords>;

/** T188: who the translation's AI calls are in AI Model Activity (Akane Chat's own calls: image-chat-activity.ts), and its version. */
type ActivityOwner = { id: string; name: string; version: string };
type Runner = { root: string; sourceDir: () => string; activity: ActivityOwner; node?: string; spawnImpl?: typeof spawn; log?: (line: string) => void };

/** The translation's run in IC-Source's folder; resolves with the translations by English word. */
function runTranslation(runner: Runner, language: UiLanguage, texts: string[], onProgress: (done: number, total: number) => void): Promise<Map<string, string>> {
    const folder = mkdtempSync(path.join(os.tmpdir(), "yaori-ui-translation-"));
    const input = path.join(folder, "input.json");
    const output = path.join(folder, "output.json");
    writeFileSync(input, JSON.stringify({ code: language.code, name: language.name, texts, activity: runner.activity }));
    return new Promise<Map<string, string>>((resolve, reject) => {
        const child = (runner.spawnImpl ?? spawn)(runner.node ?? process.execPath, [path.join("src", "ui-translation-entry.ts"), input, output], { cwd: runner.sourceDir(), env: startedProcessEnv(), stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
        let stderr = "";
        child.stdout?.on("data", (chunk) => progressLines(String(chunk), onProgress, runner.log ?? console.log));
        child.stderr?.on("data", (chunk) => { stderr = (stderr + String(chunk)).slice(-2000); passLines(String(chunk), console.warn); });
        child.on("error", (error) => { rmSync(folder, { recursive: true, force: true }); reject(new Error(`The translation could not be started: ${error.message}`)); });
        child.on("close", (exitCode) => {
            try {
                if (exitCode !== 0) throw new Error(stderr.trim().split(/\r?\n/u).at(-1) || `The translation ended with code ${exitCode}.`);
                const answer = requiredStoredJson(output, answerShape);
                if (answer.failedGroups > 0 && Object.keys(answer.translations).length === 0) throw new Error(`No part of the words was translated (${answer.failedGroups} parts failed; the log says why).`);
                resolve(new Map(Object.entries(answer.translations)));
            } catch (error) { reject(error instanceof Error ? error : new Error(String(error))); }
            finally { rmSync(folder, { recursive: true, force: true }); }
        });
    });
}

/** The run's log lines (its stderr: a part that failed, and why), passed on to Akane Chat's log. */
function passLines(text: string, log: (line: string) => void): void {
    for (const line of text.split(/\r?\n/u)) if (line.trim()) log(line);
}

/** The progress lines of the run ({ done, total }); any other line is the run's own log line, passed on. */
function progressLines(text: string, onProgress: (done: number, total: number) => void, log: (line: string) => void): void {
    for (const line of text.split(/\r?\n/u).filter((item) => item.trim())) {
        const progress = /^\{"done":(\d+),"total":(\d+)\}$/u.exec(line.trim());
        if (progress) onProgress(Number(progress[1]), Number(progress[2]));
        else log(line);
    }
}

/** [Translate the rest] (and the translation of a language just added): one at a time; its state is asked for with state(). */
export function createUiTranslationRunner(runner: Runner) {
    let state: UiTranslationState | null = null;
    const log = runner.log ?? console.log;
    async function translate(language: UiLanguage): Promise<void> {
        try {
            const plan = translationPlan(runner.root, language.code, englishWords(runner.root));
            const texts = textsOf(plan);
            const translations = texts.length === 0 ? new Map<string, string>() : await runTranslation(runner, language, texts, (done, total) => { state = { ...state!, done, total }; });
            const placed = placeTranslations(runner.root, language.code, plan, translations, log);
            state = { ...state!, ...placed, running: false };
            log(`[UI language] ${language.code}: ${placed.placed} words translated, ${placed.kept} kept English (placeholders), ${placed.left} not translated.`);
        } catch (error) {
            state = { ...state!, running: false, error: error instanceof Error ? error.message : String(error) };
            console.error(`[UI language] ${language.code}: the translation failed: ${state.error}`);
        }
    }
    return {
        state: (): UiTranslationState | null => state,
        /** Translates into a language the user added (addUiLanguage's or languageToTranslate's: each reads the languages once). */
        start(language: UiLanguage): UiTranslationState {
            if (state?.running) throw new UiTranslationError(409, `The words are being translated into ${state.code}; wait until it ends.`);
            state = { code: language.code, name: language.name, running: true, done: 0, total: 0 };
            void translate(language);
            return state;
        },
    };
}
