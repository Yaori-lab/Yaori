'use strict';
// v0.8.16.0 (the product is the portable kind, one ZIP, with the other servers under servers too; the Characters themselves are not servers and stay at the top): where the parts of a deployment are. The same file in
// the Launcher, Deploy, the integration tests and servers/local; install-layout.ts says the same for the programs.
//
//   <root>/                       start-all, stop-all, update, README, LICENSE, docs/
//     servers/                    the servers: akane-chat, llm-activity, heavens-door, d4c,
//                                 local (the setup of the local servers: Ollama, BGE-M3 sparse, SearXNG, the image server)
//     independent-character-source    the Character program (the template every Character is made from)
//     independent-characters    the Characters themselves, one folder per Character (<id>)
//     launcher/  deploy/  integration-tests/
//
// A server runs with its own folder as the working directory (servers/<name>), a Character with its own
// (the Character's folder under independent-characters): both are two levels below the root.
const path = require('node:path');

const SERVERS_DIR = 'servers';
const SERVER_DIRS = Object.freeze({ akaneChat: 'akane-chat', llmActivity: 'llm-activity', heavensDoor: 'heavens-door', d4c: 'd4c', local: 'local' });
const CHARACTERS_DIR = 'independent-characters';
const CHARACTER_SOURCE_DIR = 'independent-character-source';
const LAUNCHER_DIR = 'launcher';
const DEPLOY_DIR = 'deploy';
const DOCS_DIR = 'docs';

/** The root of the deployment from a server's or a Character's working directory (two levels below it). */
function installRootFrom(cwd = process.cwd()) { return path.resolve(cwd, '..', '..'); }
/** A server's folder: <root>/servers/<name>. */
function serverDir(root, name) { return path.join(root, SERVERS_DIR, name); }
function charactersDir(root) { return path.join(root, CHARACTERS_DIR); }
function characterDirOf(root, instanceId) { return path.join(charactersDir(root), instanceId); }
function characterSourceDir(root) { return path.join(root, CHARACTER_SOURCE_DIR); }
function launcherDir(root) { return path.join(root, LAUNCHER_DIR); }
/** v0.8.23.5: the product's documents of a language (<root>/docs/<locale>): the User Guide and Roadmap the Concierge and Butler guide by. */
function docsDir(root, locale) { return path.join(root, DOCS_DIR, locale); }
/** T164: the UI languages the user adds (<root>/servers/akane-chat/data/ui-languages; an update does not replace the data). */
function uiLanguagesDir(root) { return path.join(serverDir(root, SERVER_DIRS.akaneChat), 'data', 'ui-languages'); }

module.exports = { SERVERS_DIR, SERVER_DIRS, CHARACTERS_DIR, CHARACTER_SOURCE_DIR, LAUNCHER_DIR, DEPLOY_DIR, DOCS_DIR, installRootFrom, serverDir, uiLanguagesDir, charactersDir, characterDirOf, characterSourceDir, launcherDir, docsDir };
