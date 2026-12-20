/**
 * v0.8.16.0 (the product is the portable kind, one ZIP, with the other servers under servers too; the Characters themselves are not servers and stay at the top): where the parts of a deployment are. Every program
 * that looks for another part goes through this file (the same file in Akane Chat and Heaven's Door (Gold Experience
 * until v0.8.19.0, Crazy Diamond until v0.8.17.6); install-layout.js is the same for the Launcher, Deploy, the integration tests and servers/local).
 *
 *   <root>/                       start-all, stop-all, update, README, LICENSE, docs/
 *     servers/                    the servers: akane-chat, llm-activity, heavens-door, d4c,
 *                                 local (the setup of the local servers: Ollama, BGE-M3 sparse, SearXNG, the image server)
 *     independent-character-source    the Character program (the template every Character is made from)
 *     independent-characters    the Characters themselves, one folder per Character (<id>)
 *     launcher/  deploy/  integration-tests/
 *
 * A server runs with its own folder as the working directory (servers/<name>), a Character with its own
 * (the Character's folder under independent-characters): both are two levels below the root.
 */
import path from "node:path";

export const SERVERS_DIR = "servers";
export const SERVER_DIRS = Object.freeze({
    akaneChat: "akane-chat",
    llmActivity: "llm-activity",
    heavensDoor: "heavens-door",
    d4c: "d4c",
    local: "local",
});
export type ServerName = (typeof SERVER_DIRS)[keyof typeof SERVER_DIRS];
export const CHARACTERS_DIR = "independent-characters";
export const CHARACTER_SOURCE_DIR = "independent-character-source";
export const LAUNCHER_DIR = "launcher";
export const DEPLOY_DIR = "deploy";
export const DOCS_DIR = "docs";

/** The root of the deployment from a server's or a Character's working directory (two levels below it). */
export function installRootFrom(cwd: string = process.cwd()): string { return path.resolve(cwd, "..", ".."); }
/** A server's folder: <root>/servers/<name>. */
export function serverDir(root: string, name: ServerName): string { return path.join(root, SERVERS_DIR, name); }
/** The Characters' folder, and one Character's. */
export function charactersDir(root: string): string { return path.join(root, CHARACTERS_DIR); }
export function characterDirOf(root: string, instanceId: string): string { return path.join(charactersDir(root), instanceId); }
/** The Character program (the template). */
export function characterSourceDir(root: string): string { return path.join(root, CHARACTER_SOURCE_DIR); }
export function launcherDir(root: string): string { return path.join(root, LAUNCHER_DIR); }
/** v0.8.23.5: the product's documents of a language (<root>/docs/<locale>): the User Guide and Roadmap the Concierge and Butler guide by. */
export function docsDir(root: string, locale: string): string { return path.join(root, DOCS_DIR, locale); }
/** T164: the UI languages the user adds (<root>/servers/akane-chat/data/ui-languages; an update does not replace the data). */
export function uiLanguagesDir(root: string): string { return path.join(serverDir(root, SERVER_DIRS.akaneChat), "data", "ui-languages"); }
