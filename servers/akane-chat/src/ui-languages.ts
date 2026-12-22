/**
 * T164: the UI languages the user adds. The product's own languages are its pages' i18n/locales.json; a language the user adds
 * is a folder of the user's data, which an update does not replace:
 *
 *   <root>/servers/akane-chat/data/ui-languages/<code>/language.json      { "code": "<code>", "name": "<its own name>", "dir": "ltr" | "rtl" }
 *   <root>/servers/akane-chat/data/ui-languages/<code>/<the product folder of a bundle, from the root>/<code>.json
 *
 * e.g. servers/heavens-door/public/settings/i18n/<code>.json. A word the folder has not translated is English (the pages' fallback).
 * The folder is install-layout's uiLanguagesDir. The same file in Akane Chat, Heaven's Door and D4C (R13): each server adds these languages to its locales.json and serves their
 * bundles, so the pages need nothing of their own. A folder that cannot be read is an error naming it (R10). A folder named for a
 * product language is not a language the user added (T246: a product language's words are the product's) and is not read.
 */
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { SERVER_DIRS, serverDir, uiLanguagesDir } from "./install-layout.ts";
import { requiredStoredJson, storedShape, storedOneOf, StoredDataError } from "./stored-file.ts";

type Registry = { locales: Array<{ code: string }> };
const registryShape = storedShape<Registry>({ locales: [{ code: "string" }] });

export type UiLanguage = { code: string; name: string; dir: "ltr" | "rtl" };

const languagePart = { code: "string", name: "string", dir: storedOneOf("ltr", "rtl") } as const;
const languageShape = storedShape<UiLanguage>(languagePart);
const productLanguagesShape = storedShape<{ locales: UiLanguage[] }>({ locales: [languagePart] });

/** The product's UI languages (Akane Chat's public/i18n/locales.json; every screen has these). */
export function productUiLanguages(root: string): UiLanguage[] {
    return requiredStoredJson(path.join(serverDir(root, SERVER_DIRS.akaneChat), "public", "i18n", "locales.json"), productLanguagesShape).locales;
}

/**
 * The folders of the user's languages that are no product language (T246: those are the product's). The product's languages are
 * read only when there is a folder, unless the caller has read them already (`productCodes`).
 */
function addedLanguageFolders(root: string, names: readonly string[], productCodes: readonly string[] | undefined): string[] {
    if (names.length === 0) return [];
    const codes = new Set((productCodes ?? productUiLanguages(root).map((language) => language.code)).map((code) => code.toLowerCase()));
    return names.filter((name) => !codes.has(name.toLowerCase()));
}


/** A BCP 47 tag as a folder name: letters, digits and "-" only, up to 20 (as a page's <html lang> and the setting take it). */
export function isLanguageCode(code: string): boolean {
    if (!/^[A-Za-z0-9-]{2,20}$/u.test(code)) return false;
    try { new Intl.Locale(code); return true; } catch { return false; }
}

/** The languages the user added, by folder name; none when there is no folder (`productCodes`: the product's languages, when read already). */
export function userUiLanguages(root: string, productCodes?: readonly string[]): UiLanguage[] {
    const dir = uiLanguagesDir(root);
    let names: string[];
    try { names = readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort(); }
    catch (error) {
        if ((error as NodeJS.ErrnoException | null)?.code === "ENOENT") return [];
        throw new StoredDataError(dir, error instanceof Error ? error.message : String(error));
    }
    return addedLanguageFolders(root, names, productCodes).map((name) => {
        const file = path.join(dir, name, "language.json");
        if (!isLanguageCode(name)) throw new StoredDataError(path.join(dir, name), "not a language tag");
        const language = requiredStoredJson(file, languageShape);
        if (language.code !== name) throw new StoredDataError(file, `"code" is not the folder's name (${name})`);
        return { code: language.code, name: language.name, dir: language.dir };
    });
}

/** A page's locales.json with the user's languages added after the product's (a product language keeps its entry). */
export function localesWithUserLanguages<T extends { locales: Array<{ code: string }> }>(registry: T, root: string): T {
    const codes = registry.locales.map((item) => item.code);
    const own = new Set(codes);
    return { ...registry, locales: [...registry.locales, ...userUiLanguages(root, codes).filter((language) => !own.has(language.code))] };
}

/** The codes of a page's locales.json and the user's languages. */
export function uiLanguageCodes(productCodes: readonly string[], root: string): string[] {
    return [...new Set([...productCodes, ...userUiLanguages(root, productCodes).map((language) => language.code)])];
}

/**
 * The user's file for a bundle a page asks for (`relative`: the path under the server's public folder, as "i18n/<code>.json" or
 * "settings/i18n/character-editor/<code>.json"), or null when it is no bundle of a language the user added, or that language
 * has not translated it (the product's file, else English, is used then).
 */
export function userBundleFile(root: string, publicDir: string, relative: string): string | null {
    const parts = relative.split("/");
    const name = parts.at(-1) ?? "";
    if (!parts.includes("i18n") || parts.some((part) => !part || part === "." || part === "..") || !name.endsWith(".json") || name === "locales.json") return null;
    const code = name.slice(0, -".json".length);
    if (!userUiLanguages(root).some((language) => language.code === code)) return null;
    const file = path.join(uiLanguagesDir(root), code, path.relative(root, publicDir), ...parts);
    return existsSync(file) ? file : null;
}

/**
 * What a server sends for a file of its public folder (`relative`, normalized, under `publicDir`) where the user's languages count:
 * a page's i18n/locales.json with them added ({ registry }), a bundle the user translated ({ file }), or null (the product's file).
 */
export function uiLanguageAnswer(root: string, publicDir: string, relative: string): { registry: Registry } | { file: string } | null {
    if (relative === "i18n/locales.json") return { registry: localesWithUserLanguages(requiredStoredJson(path.join(publicDir, "i18n", "locales.json"), registryShape), root) };
    const file = userBundleFile(root, publicDir, relative);
    return file ? { file } : null;
}
