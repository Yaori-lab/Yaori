import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  cpSync, existsSync, lstatSync, mkdirSync, readdirSync, openSync, closeSync,
  rmSync, rmdirSync, statSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
// v0.8.16.0: where the parts of a deployment are (the servers under servers/, the Characters at the top); the same file as the Launcher's.
import { SERVER_DIRS, serverDir, charactersDir, characterSourceDir, launcherDir, docsDir } from './install-layout.cjs';
// v0.8.17.0: the migration of an installation (migration.js) is a part of the update: planned with the check, done first by
// the update. It lives here in deploy/ only, never in the product's programs. (v0.8.22.8 took it out; v0.8.22.13 put the
// frame back: from 0.9 an update needs it. It has no step in 0.8.)
// T123 (Y52-01): the migration's writes are kept in its backup, which is put back with the programs when the update fails.
import {
  planMigration, migrateInstallation, migrationLines, migrationBackupDir, openMigrationBackup, restoreMigrationBackup,
  removeMigrationBackup, recoverMigrationBackups, writeFileWhole, readEnvValues,
} from './migration.js';
// v0.8.20.18 (R10): what is stored is read through the one entry (the same file as the Launcher's): "none" is only a file that is
// not there; one that cannot be read, is not JSON or has another shape is an error naming it.
import { HELD_CODES, placeWrittenSync, storedText, storedJson, storedShape, requiredStoredObject, requiredStoredText } from './stored-file.cjs';
import { GUIDE_KINDS, LOCALE_FOLDER_PATTERN, offeredOf } from './guide-looks.js';

// Yaori Deploy re-deployment. It never provisions, renames or deletes a Character.
// The root start-all.cmd and stop-all.cmd are release files, not generated output.
//
// v0.8.9.2.5.3: the new version is read from the release this deploy.js belongs to (the folder above deploy/),
// and the installed Yaori folder given on the command line is updated from it. The installed folder no
// longer needs *-source staging folders.
export const TOOL_VERSION = '0.9.104.5';
const TRANSACTION_FILE = path.join('deploy', 'data', 'active-transaction.json');
const MANAGED_DIRS = new Set(['src', 'scripts', 'monitor', 'assets', 'docs', 'test', 'i18n']); // v0.8.19.211: i18n (the Launcher's words)
// Every directory of public/ is the release's (static) but the private ones (PUBLIC_PRIVATE_DIRS, made by the running program).
const PUBLIC_STATIC_FILE_RE = /\.(?:html|js|mjs|css|ts|json|svg|ico|png|jpg|jpeg|webp|gif)$/iu;
const PUBLIC_PRIVATE_DIRS = new Set(['users', 'characters']);
// Config is no longer protected as an entire directory. Only known private
// Character registry files remain unmanaged; shipped JSON files are upgraded.
const PRIVATE_CONFIG_FILES = new Set(['independent-characters.json', 'independent-character-secrets.cmd']);
function isManagedConfigEntry(name) {
  if (!name.startsWith('config/')) return false;
  const leaf = name.slice('config/'.length);
  return /^[^/\\]+\.json$/u.test(leaf) && !PRIVATE_CONFIG_FILES.has(leaf);
}
// v0.8.13.61: Linux is supported; each component's start.sh (and the launcher's start-all.sh / stop-all.sh) ships next to
// its .cmd and is updated the same way (the copy keeps the executable bit).
const MANAGED_ROOT_FILES = new Set([
  'package.json', 'package-lock.json', 'tsconfig.json', 'tsconfig.build.json',
  'start.cmd', 'launcher.js', 'start-all.cmd', 'stop-all.cmd', // v0.8.19.168: no README (the product has it at its root only)
  'start.sh', 'start-all.sh', 'stop-all.sh',
  // v0.8.19.112: the Launcher's backup (Akane Chat's [Back up now] and the scheduled backup start it).
  'backup.js', 'backup.cmd', 'backup.sh',
  // v0.8.19.225: the update of the Launcher (started by the update icon of the menu and by [Update Yaori] of the first-run page; no update.cmd / update.sh).
  'update.js', 'update.cmd', 'update.sh',
  // The Node.js version check of the launcher (start-all and update run it).
  'node-version.js',
  // T255: the one lookup of Node.js every script uses, and what start-all downloads when there is none (servers/local/node, never touched here).
  'node.sh', 'node.cmd', 'node-install.sh', 'node-install.cmd', 'node-runtime.txt',
  // T266: the Node.js of node-runtime.txt for the update window and update.js --node.
  'node-runtime.js',
  // A582-01: what start-all runs to remove the other Node.js versions inside once the chat answers on the one of node-runtime.txt.
  'node-settled.js',
  // T305: the one place that asks for and records the consent of this device and user to the LICENSE of Yaori (start-all and launcher.js run it).
  'license.sh', 'license.cmd', 'license.ps1',
  // The one HTTP server of the passing screens of the Launcher (backup.js and update.js use it).
  'status-page.js',
  // v0.8.16.0: where the parts of a deployment are (the Launcher's copy; Deploy's own is install-layout.cjs).
  'install-layout.js',
  // v0.8.16.1: how the Launcher starts and stops the local servers of servers/local/launch.json (the same file as servers/local/setup/local-launch.js).
  'local-launch.js',
  // v0.8.19.168: the starting window of start-all (Windows).
  'starting-window.js',
  // v0.8.20.14: the entry for reading stored data of the programs in JavaScript (local-launch.js reads through it; the same file as servers/local/setup/stored-file.cjs).
  'stored-file.cjs',
  // v0.8.15.145 to v0.8.15.153 the setups of the local servers (Ollama, BGE-M3 sparse, SearXNG) were Launcher files here.
  // v0.8.15.154 (the local LLM's installation and setup in a ZIP apart from the product): they ship apart from Yaori, in
  // LocalServers-v(version).zip, so none is listed (no quote mark in a comment of this list: the test of
  // v0.8.15.5 reads the names between quote marks). Copies an update left in an installed launcher are not removed.
]);
// config/settings.json is every subsystem's configuration file; Independent Character also ships
// config/models.json (all LLM / embedding settings) and config/features.json.
const REQUIRED_CONFIG = {
  'Independent Character': ['config/settings.json', 'config/models.json', 'config/features.json'],
  'akane-chat': ['config/settings.json'],
  'llm-activity': ['config/settings.json'],
  'heavens-door': ['config/settings.json'],
  'launcher': ['config/settings.json'],
  'd4c': ['config/settings.json'],
};
function assertRequiredConfig(type, entries, sourceLabel) {
  for (const name of REQUIRED_CONFIG[type] ?? []) {
    if (!entries.includes(name)) fail(`${sourceLabel} source lacks ${name}.`);
  }
}
// config/settings.json, models.json and features.json hold the user's own values (UI locale/time zone,
// active USER, detailedLogs, ports, disabledProviders, embedding backends, model parameters, features...).
// On redeploy the installed values are kept; only keys new in the release are added. Keys the release no
// longer defines are removed, because every subsystem rejects unknown keys at startup.
// A value whose JSON type changed in the release takes the release value (the old one would fail validation). null is no type:
// a value that may be left unchosen (features.json jurisdictionModel: null is Automatic) keeps the installed value either way.
// Arrays of objects identified by "id" (models.json "models") are merged entry by entry: entries in both are
// merged as above and follow release order, release-only entries are added, and installed-only entries are
// user additions (AI models change faster than product releases) and are kept unchanged after them.
// v0.8.15.19 (B42-2): the model entries of models.json ("models") keep everything the user has.
// A model the release also ships keeps its installed values and every installed key, also keys the release does not
// define (e.g. temperature) and values whose JSON type differs; only keys new in the release are added. Models whose
// id is new in the release are added. The rest of models.json and the other files follow the rules above.
// Not kept: the fields that follow the makers' catalogs (RELEASE_CATALOG_FIELDS: pricing, selectable, capabilities) are the release's.
const MERGED_CONFIG_ENTRIES = new Set(['config/settings.json', 'config/models.json', 'config/features.json']);
// v0.8.15.158 (an update lost the local LLM Embedding settings): the Embedding models
// ("embeddingModels") too. Merged as settings until v0.8.15.157, a key the release does not ship was removed: the server
// URL (baseUrl) and the key's variable (apiKeyEnv) of a local Embedding model (Qwen3-Embedding, BGE-M3 sparse) set in
// [Detailed settings] were lost by every update (v0.8.15.154 kept the AI models' URLs, not these).
// v0.8.23.53 (T179: the comment of a shipped image model, which the USER writes in its [Detailed settings], was gone after an
// update; a local image model, not shipped, kept its own): the image models ("imageModels") too.
const USER_KEPT_ID_LISTS = { 'config/models.json': new Set(['models', 'embeddingModels', 'imageModels']) };
function isIdList(value) {
  return Array.isArray(value) && value.every((item) => jsonKind(item) === 'object' && typeof item.id === 'string' && item.id)
    && new Set(value.map((item) => item.id)).size === value.length;
}
/** B42-2: installed keys and values win; keys only in the release are added; nothing installed is removed or replaced. */
function mergeKeepingInstalled(release, installed, prefix, changes) {
  const merged = {};
  for (const key of Object.keys(release)) {
    const at = `${prefix}.${key}`;
    if (!Object.hasOwn(installed, key)) { merged[key] = release[key]; changes.added.push(at); continue; }
    const r = release[key], i = installed[key];
    merged[key] = jsonKind(r) === 'object' && jsonKind(i) === 'object' ? mergeKeepingInstalled(r, i, at, changes) : i;
  }
  for (const key of Object.keys(installed)) {
    if (Object.hasOwn(release, key)) continue;
    merged[key] = installed[key];
    changes.kept.push(`${prefix}.${key}`);
  }
  return merged;
}
function mergeIdList(release, installed, at, changes, keepInstalled) {
  const byId = new Map(installed.map((item) => [item.id, item]));
  const merged = release.map((item) => {
    const old = byId.get(item.id);
    if (!old) { changes.added.push(`${at}[${item.id}]`); return item; }
    if (keepInstalled) return withReleaseCatalog(item, mergeKeepingInstalled(item, old, `${at}[${item.id}]`, changes), `${at}[${item.id}]`, changes);
    return withReleaseCatalog(item, mergeSettings(item, old, `${at}[${item.id}]`, changes).merged, `${at}[${item.id}]`, changes);
  });
  const releaseIds = new Set(release.map((item) => item.id));
  for (const item of installed) {
    if (releaseIds.has(item.id)) continue;
    merged.push(item);
    changes.kept.push(`${at}[${item.id}]`);
  }
  return merged;
}
/**
 * The fields of a model entry that follow the makers' catalogs, which each release follows, and that no screen edits (the screens'
 * fields: model-capabilities.ts EDITABLE_MODEL_FIELDS): an update gives them the release's value, also taking one away the release
 * leaves out (an entry without `selectable` can be chosen; one without `pricing` has no price known).
 * - pricing (v0.8.19.189: GPT-5.6 Sol's price went from the pull-downs; an update never brought the newer price);
 * - selectable (v0.8.23.34: Fugu Max v1.0, which a release made selectable, stayed not selectable in an installed models.json);
 * - capabilities (T191: what a model takes, when its entry states it: model-capabilities.ts DeclaredCapabilities).
 */
const RELEASE_CATALOG_FIELDS = ['pricing', 'selectable', 'capabilities'];
function withReleaseCatalog(release, merged, at, changes) {
  const result = { ...merged };
  for (const key of RELEASE_CATALOG_FIELDS) {
    if (JSON.stringify(release[key]) === JSON.stringify(merged[key])) continue;
    if (Object.hasOwn(release, key)) { result[key] = release[key]; changes.replaced.push(`${at}.${key}`); continue; }
    delete result[key];
    const kept = changes.kept.indexOf(`${at}.${key}`); // mergeKeepingInstalled kept it as the user's
    if (kept >= 0) changes.kept.splice(kept, 1);
    changes.removed.push(`${at}.${key}`);
  }
  return result;
}
function jsonKind(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}
// userKeptIdLists: the paths (e.g. "models") of id lists whose shared entries are merged by mergeKeepingInstalled.
function mergeSettings(release, installed, prefix = '', changes = { added: [], removed: [], replaced: [], kept: [] }, userKeptIdLists = new Set()) {
  const merged = {};
  const pathOf = (key) => (prefix ? `${prefix}.${key}` : key);
  for (const key of Object.keys(release)) {
    const at = pathOf(key);
    if (!Object.hasOwn(installed, key)) { merged[key] = release[key]; changes.added.push(at); continue; }
    merged[key] = mergeSettingValue(release[key], installed[key], at, changes, userKeptIdLists);
  }
  for (const key of Object.keys(installed)) {
    if (!Object.hasOwn(release, key)) changes.removed.push(pathOf(key));
  }
  return { merged, changes };
}
/** v0.8.23.34 (R24, split from mergeSettings): the value of a key both have, by the rules of the merge (objects and id lists in turn). */
function mergeSettingValue(r, i, at, changes, userKeptIdLists) {
  if (jsonKind(r) === 'object' && jsonKind(i) === 'object') return mergeSettings(r, i, at, changes, userKeptIdLists).merged;
  if (isIdList(r) && isIdList(i)) return mergeIdList(r, i, at, changes, userKeptIdLists.has(at));
  if (jsonKind(r) === jsonKind(i) || r === null || i === null) return i;
  changes.replaced.push(at);
  return r;
}
function readSettingsObject(file, label, entry) {
  try { return requiredStoredObject(file); } // v0.8.20.18 (R10): the entry's error says the file and the reason
  catch (e) { return fail(`${label} ${entry} cannot be used; fix it before redeploying: ${e.message}`); }
}
function configMergePlan(source, target, entries, label) {
  const plans = {};
  for (const entry of entries.filter((name) => MERGED_CONFIG_ENTRIES.has(name))) {
    const installedFile = path.join(target, entry);
    if (!existsSync(installedFile)) continue; // nothing installed yet: ship the release file as is
    const release = readSettingsObject(path.join(source, entry), `${label} source`, entry);
    const installed = readSettingsObject(installedFile, label, entry);
    const { merged, changes } = mergeSettings(release, installed, '', undefined, USER_KEPT_ID_LISTS[entry]);
    const content = `${JSON.stringify(merged, null, 2)}\n`;
    plans[entry] = { merged, content, ...changes };
  }
  return plans;
}
/**
 * A50-01 (the audit of 0.9.50: a release that narrows what a model takes, its `capabilities`, kept the user's stored value, say
 * effort high, beside the new list, and the update wrote a models.json its programs refuse at their start): the merged models.json
 * goes through the start check of the release's own program (its src/models-file.ts validateModels, the one the program runs),
 * before anything is written. One it refuses stops the update with the check's words (the model, the field and what it takes):
 * the user changes that setting in [Detailed settings] and updates again. Nothing is dropped or changed for the user here.
 * T346: every models.json of the update in one run of Node.js (one run each, with many Characters, was nearly all the plan's time).
 */
function checkMergedModels(updates) {
  const checks = updates.filter((u) => u.configMerge?.['config/models.json'])
    .map((u) => ({ label: updateLabel(u), check: path.join(u.source, 'src', 'models-file.ts'), content: u.configMerge['config/models.json'].content }))
    .filter(({ check }) => existsSync(check)); // not of a module whose models.json its program does not check this way
  if (!checks.length) return;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', MODELS_CHECK], { input: JSON.stringify(checks.map(({ check, content }) => ({ check: pathToFileURL(check).href, content }))), encoding: 'utf8' });
  if (run.status !== 0) fail(`The config/models.json files of this update could not be checked (${run.error?.message ?? run.stderr.trim().split('\n').pop()}); nothing was changed.`);
  const refused = JSON.parse(run.stdout);
  if (!refused) return;
  fail(`${checks[refused.index].label} config/models.json after this update would not pass its start check (${refused.reason.split('\n')[0]}); nothing was changed. Change that setting of the AI model in [Detailed settings] to one this version takes, then update again.`);
}
/** What the errors call an update's folder. */
const updateLabel = (u) => (u.identity ? `Character ${path.basename(u.target)}` : u.type);
/** The program that checks them all: it reads [{ check, content }] and says the first one refused ({ index, reason }), or null. */
const MODELS_CHECK = `let text = ""; for await (const chunk of process.stdin) text += chunk;
let refused = null;
for (const [index, { check, content }] of JSON.parse(text).entries()) {
  const { validateModels } = await import(check);
  try { validateModels(JSON.parse(content)); } catch (error) { refused = { index, reason: String(error?.message ?? error) }; break; }
}
process.stdout.write(JSON.stringify(refused));`;
// v0.8.16.0: each module's folder (`dirOf`) comes from install-layout.cjs: the servers under servers/, the Launcher at the
// top. `targetName` stays the module's name (the type in the plan and the key of REQUIRED_CONFIG).
const MODULES = [
  { targetName: 'akane-chat', packageName: 'akane-chat', dirOf: (root) => serverDir(root, SERVER_DIRS.akaneChat) },
  { targetName: 'llm-activity', packageName: 'yaori-llm-activity', dirOf: (root) => serverDir(root, SERVER_DIRS.llmActivity) },
  { targetName: 'heavens-door', packageName: 'yaori-heavens-door', dirOf: (root) => serverDir(root, SERVER_DIRS.heavensDoor) },
  { targetName: 'launcher', packageName: 'yaori-launcher', dirOf: (root) => launcherDir(root) },
  // D4C (the SillyTavern migration; its data/ holds the migration ledger and is never replaced).
  { targetName: 'd4c', packageName: 'yaori-d4c', dirOf: (root) => serverDir(root, SERVER_DIRS.d4c) },
  // v0.8.16.0: the setup of the local servers (the former LocalServers ZIP), servers/local: its program is setup/
  // (package.json there) and the wrappers beside it (v0.8.19.168: no README). Its entries are fixed (`entries`); what the setups write
  // later (0.8.16.1: the servers' own folders under servers/local) is outside them and never touched.
  // Like every program, updated when installed and skipped when not.
  { targetName: 'local', packageName: 'yaori-local-servers', dirOf: (root) => serverDir(root, SERVER_DIRS.local), packageDir: 'setup',
    entries: ['setup'] }, // v0.8.19.168: no README; v0.8.19.204: no setup-local-servers (the setup is Yaori's own window); v0.8.19.207: no command-line
];
/**
 * v0.8.16.5: the release files at the product's root (the forwarding start-all / stop-all, update, the READMEs, the licence,
 * the documents) are refreshed too, so an update brings the whole product to the release's version. Nothing else at the root
 * is touched (independent-characters/, servers/, launcher/ and the rest are the modules' own; deploy/ and integration-tests/
 * are tools used from the release, not from the installation). No package.json: the version shown is this release's.
 */
export const PRODUCT_ROOT_ENTRIES = Object.freeze(['README.md', 'README.ja.md', 'LICENSE', 'start-all.cmd', 'start-all.sh', 'stop-all.cmd', 'stop-all.sh', 'docs']); // v0.8.19.225: no update.cmd / update.sh (launcher/update.js)
export const PRODUCT_ROOT_TYPE = 'product';
const PRODUCT_ROOT_MODULE = { targetName: PRODUCT_ROOT_TYPE, dirOf: (root) => root, entries: PRODUCT_ROOT_ENTRIES };
/** The release this deploy.js was shipped in. */
export const DEFAULT_RELEASE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function samePath(a, b) {
  const norm = (p) => path.resolve(p).replace(/[\\/]+$/u, '');
  return process.platform === 'win32' ? norm(a).toLowerCase() === norm(b).toLowerCase() : norm(a) === norm(b);
}

function fail(message) { throw new Error(message); }
function readJson(file) { return requiredStoredObject(file); } // v0.8.20.18 (R10): an object, or an error naming the file
function isDirectory(p) { return existsSync(p) && statSync(p).isDirectory(); }
function isFile(p) { return existsSync(p) && statSync(p).isFile(); }
function assertOrdinaryDirectory(p, label) {
  if (!isDirectory(p) || lstatSync(p).isSymbolicLink()) fail(`${label} is not an ordinary directory: ${p}`);
}
function assertNoSymlinks(p) {
  const stack = [p];
  while (stack.length) {
    const at = stack.pop();
    if (lstatSync(at).isSymbolicLink()) fail(`Symlink is not allowed in deploy-managed code: ${at}`);
    if (statSync(at).isDirectory()) for (const name of readdirSync(at)) stack.push(path.join(at, name));
  }
}
function parseArgs(argv) {
  const dryRun = argv.includes('--dry-run');
  const positional = argv.filter((a) => a !== '--dry-run');
  if (positional.length !== 1 || !positional[0].trim() || argv.some((a) => a.startsWith('--') && a !== '--dry-run')) {
    fail('Usage: deploy.cmd "C:\\Yaori"  (plan.cmd uses the same single path argument)');
  }
  return { root: path.resolve(positional[0]), dryRun };
}
function getPackageVersion(folder, expectedName) {
  const pkgPath = path.join(folder, 'package.json');
  if (!isFile(pkgPath)) fail(`Missing package.json: ${pkgPath}`);
  const pkg = readJson(pkgPath);
  if (pkg.name !== expectedName || typeof pkg.version !== 'string' || !pkg.version.trim()) {
    fail(`Unexpected package name/version: ${pkgPath}; expected ${expectedName}`);
  }
  return pkg.version;
}
// v0.8.9.3.1: the installed IC-Source is the template Akane Chat copies when the user adds a Character.
const TEMPLATE_MODULE = 'independent-character-source';
const TEMPLATE_ROOT_FILES = new Set(['.env.example']);
/** v0.8.16.5: the named entries of the modules with a fixed list (servers/local, the product's root) are managed too. */
const FIXED_ENTRIES = new Set([...MODULES.flatMap((m) => m.entries ?? []), ...PRODUCT_ROOT_ENTRIES]);
function isManagedEntry(name) {
  if (TEMPLATE_ROOT_FILES.has(name)) return true;
  if (FIXED_ENTRIES.has(name)) return true;
  if (MANAGED_DIRS.has(name) || MANAGED_ROOT_FILES.has(name) || isManagedConfigEntry(name)) return true;
  if (!name.startsWith('public/')) return false;
  const tail = name.slice('public/'.length);
  if (!tail || tail.includes('/') || tail.includes('\\')) return false;
  if (PUBLIC_PRIVATE_DIRS.has(tail)) return false;
  return PUBLIC_STATIC_FILE_RE.test(tail) || !path.extname(tail); // a file of the release, or any directory (a name without an extension)
}
/** v0.8.16.0: a module whose entries are named (servers/local): each must exist in the release as a file or an ordinary directory. */
function fixedEntries(source, names, label) {
  for (const name of names) {
    const item = path.join(source, name);
    if (!existsSync(item)) fail(`${label} lacks ${name}.`);
    if (lstatSync(item).isSymbolicLink() || (!statSync(item).isDirectory() && !statSync(item).isFile())) fail(`Invalid source entry: ${name}`);
  }
  return [...names];
}
/** The managed root files and directories of a release (package.json, src, ...). */
function rootEntries(source) {
  const entries = [];
  for (const item of readdirSync(source, { withFileTypes: true })) {
    const { name } = item;
    if (MANAGED_DIRS.has(name) || MANAGED_ROOT_FILES.has(name)) {
      if (item.isSymbolicLink() || (!item.isDirectory() && !item.isFile())) fail(`Invalid source entry: ${name}`);
      if (item.isDirectory() && !MANAGED_DIRS.has(name)) fail(`Unexpected directory: ${name}`);
      entries.push(name);
    }
  }
  return entries;
}
/** The managed files of the release's config directory, when it has one. */
function configEntries(source) {
  const entries = [];
  const configDir = path.join(source, 'config');
  if (!existsSync(configDir)) return entries;
  assertOrdinaryDirectory(configDir, 'Source config');
  for (const item of readdirSync(configDir, { withFileTypes: true })) {
    const name = `config/${item.name}`;
    if (!isManagedConfigEntry(name)) continue;
    if (item.isSymbolicLink() || !item.isFile()) fail(`Invalid config file: ${name}`);
    entries.push(name);
  }
  return entries;
}
/** The release's entries of the public directory, when it has one; the private image directories stay out. */
function publicEntries(source) {
  const entries = [];
  const publicDir = path.join(source, 'public');
  if (!isDirectory(publicDir)) return entries;
  assertOrdinaryDirectory(publicDir, 'Source public');
  for (const item of readdirSync(publicDir, { withFileTypes: true })) {
    const name = `public/${item.name}`;
    // Generated USER/Character imagery stays inside each live subsystem.
    if (PUBLIC_PRIVATE_DIRS.has(item.name)) continue;
    if (!isManagedEntry(name)) continue;
    if (item.isSymbolicLink() || (!item.isDirectory() && !item.isFile())) fail(`Invalid public entry: ${name}`);
    // v0.8.19.10: every directory but the private ones is the release's (it was failed or passed over when not named)
    entries.push(name);
  }
  return entries;
}
function deployableEntries(source) {
  const entries = [...rootEntries(source), ...configEntries(source), ...publicEntries(source)];
  for (const name of entries) assertNoSymlinks(path.join(source, name));
  if (!entries.includes('package.json')) fail(`Package is missing: ${source}`);
  return entries.sort((a, b) => a.localeCompare(b, 'en'));
}

const IC_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/u;
/**
 * Identity check for a deployed IC. .env is the IC's own runtime identity (instance ID, Character ID, port, token)
 * and character-local.json mirrors it for Heaven's Door and deploy; deploy never creates or edits either.
 */
function checkCharacterIdentity(target, dirName, seenIds) {
  assertOrdinaryDirectory(path.join(target, 'data'), `Character ${dirName} data`);
  assertOrdinaryDirectory(path.join(target, 'config'), `Character ${dirName} config`);
  const identityPath = path.join(target, 'character-local.json');
  const envPath = path.join(target, '.env');
  if (!isFile(envPath)) {
    fail(`Character ${dirName}: .env is missing: ${envPath}\n`
      + '  .env holds this Character\'s identity, token and API keys. Deploy never creates it.\n'
      + '  Copy .env from the previous installation of this Character into that folder, then run plan again.');
  }
  const env = readEnvValues(requiredStoredText(envPath));
  const envInstanceId = (env.YAORI_CHARACTER_INSTANCE_ID ?? '').trim();
  if (!envInstanceId) {
    fail(`Character ${dirName}: .env has no YAORI_CHARACTER_INSTANCE_ID: ${envPath}\n`
      + `  Add the line YAORI_CHARACTER_INSTANCE_ID=${dirName} (the folder name) to .env, then run plan again.`);
  }
  if (envInstanceId !== dirName) fail(`Character instanceId disagrees with existing .env: ${target} (folder=${dirName}, .env=${envInstanceId})`);
  if (!isFile(identityPath)) fail(`Character ${dirName}: character-local.json is missing: ${identityPath}`);
  const local = readJson(identityPath);
  if (local.instanceId !== dirName || typeof local.characterId !== 'string' || !local.characterId) {
    fail(`Character folder / identity mismatch: ${identityPath}`); // v0.8.22.3: the file that does not agree with its folder (it named the folder)
  }
  if (seenIds.has(local.characterId)) fail(`Duplicate Character identity among deployed ICs: ${local.characterId}`);
  seenIds.add(local.characterId);
  // This is an identity check only. Character Card PNG and every memory file remain untouched.
  return { instanceId: local.instanceId, characterId: local.characterId }; // v0.8.22.3: without the port (nothing read it; a port of any type was passed on)
}
/** The checks every plan starts with: the folder is an installed Yaori, and this deploy.js sits in a complete release. */
function assertInstallation(root, releaseRoot) {
  if (!isDirectory(root)) fail(`The installed Yaori folder was not found: ${root}`);
  if (samePath(root, releaseRoot)) {
    fail('The selected folder is this release itself. Choose the installed Yaori folder that should be updated.');
  }
  if (!isFile(path.join(characterSourceDir(releaseRoot), 'package.json'))) {
    fail(`This deploy is not inside a complete Yaori release (independent-character-source is missing): ${releaseRoot}`);
  }
  assertOrdinaryDirectory(root, 'Deploy destination');
  if (!isDirectory(launcherDir(root)) || !isDirectory(charactersDir(root))) {
    fail(`The selected folder does not look like an installed Yaori (launcher / independent-characters not found): ${root}`);
  }
}
function buildPlan(root, releaseRoot) {
  assertInstallation(root, releaseRoot);
  assertOrdinaryDirectory(launcherDir(root), 'Launcher');
  if (!isFile(path.join(launcherDir(root), 'launcher.js'))) fail('Launcher is missing launcher.js');
  const updates = [];
  const skipped = [];
  const icSource = characterSourceDir(releaseRoot);
  updates.push(...characterUpdates(root, icSource));
  updates.push(templateUpdate(root, icSource));
  for (const m of MODULES) {
    const update = moduleUpdate(m, root, releaseRoot, skipped);
    if (update) updates.push(update);
  }
  // v0.8.16.5: the product's root release files (every entry must be in the release; the installation may lack some)
  {
    const entries = fixedEntries(releaseRoot, PRODUCT_ROOT_MODULE.entries, 'Release product root');
    updates.push({ type: PRODUCT_ROOT_MODULE.targetName, source: releaseRoot, target: root, entries, configMerge: null, sourceVersion: TOOL_VERSION, oldVersion: null });
  }
  if (!updates.some((u) => u.type !== TEMPLATE_MODULE && u.type !== PRODUCT_ROOT_MODULE.targetName)) fail('Nothing to redeploy. The selected folder has no installed Characters or subsystems.');
  assertTargetsUntouched(updates);
  checkMergedModels(updates);
  updates.skipped = skipped;
  return updates;
}
/** The update of every installed Character from the release's independent-character-source. */
function characterUpdates(root, icSource) {
  assertOrdinaryDirectory(icSource, `Release ${TEMPLATE_MODULE}`);
  const sourceVersion = getPackageVersion(icSource, 'yaori-independent-character');
  const entries = deployableEntries(icSource);
  assertRequiredConfig('Independent Character', entries, `Release ${TEMPLATE_MODULE}`);
  const icRoot = charactersDir(root);
  assertOrdinaryDirectory(icRoot, 'Installed independent-characters');
  const updates = [];
  const seenIds = new Set();
  for (const d of readdirSync(icRoot, { withFileTypes: true }).filter((x) => !x.name.startsWith('.'))) {
    if (!d.isDirectory() || d.isSymbolicLink()) fail(`Unexpected entry in independent-characters: ${d.name}`);
    const target = path.join(icRoot, d.name);
    assertOrdinaryDirectory(target, `Character ${d.name}`);
    const identity = checkCharacterIdentity(target, d.name, seenIds);
    const oldVersion = getPackageVersion(target, 'yaori-independent-character');
    const configMerge = configMergePlan(icSource, target, entries, `Character ${d.name}`);
    updates.push({ type: 'Independent Character', source: icSource, target, entries, configMerge, sourceVersion, oldVersion, identity });
  }
  return updates;
}
/** The update of the installed Character template (independent-character-source). */
function templateUpdate(root, icSource) {
  // The template's program is replaced as shipped. Its .env (the API keys entered in Akane Chat for Characters created
  // later) is user data: never a deploy entry, so an installed one is kept and the release's never ships.
  // v0.8.15.154 (an update lost the local LLM settings and the connection with them): its config files are
  // merged like a Character's (configMergePlan), as Akane Chat's settings write the user's values into them — the default
  // AI model (config/settings.json, v0.8.13.27), the settings of the default AI model and its Aux model in [Detailed settings]
  // (config/models.json, v0.8.15.75; a local LLM's server URLs, v0.8.15.152) and the Embedding model (v0.8.15.135).
  // Until v0.8.15.153 they were replaced as shipped, so an update lost them.
  const target = characterSourceDir(root);
  assertOrdinaryDirectory(target, `Installed ${TEMPLATE_MODULE}`);
  const entries = [...deployableEntries(icSource), ...[...TEMPLATE_ROOT_FILES].filter((name) => isFile(path.join(icSource, name)))];
  const oldVersion = getPackageVersion(target, 'yaori-independent-character');
  return { type: TEMPLATE_MODULE, source: icSource, target, entries, configMerge: configMergePlan(icSource, target, entries, TEMPLATE_MODULE),
    sourceVersion: getPackageVersion(icSource, 'yaori-independent-character'), oldVersion };
}
/** The update of one subsystem (MODULES), or null when the release does not ship it or it is not installed (then it is skipped). */
function moduleUpdate(m, root, releaseRoot, skipped) {
  const source = m.dirOf(releaseRoot);
  if (!existsSync(source)) return null;
  assertOrdinaryDirectory(source, `Release ${m.targetName}`);
  const target = m.dirOf(root);
  if (!existsSync(target)) { skipped.push(m.targetName); return null; }
  assertOrdinaryDirectory(target, `Installed ${m.targetName}`);
  const packageDir = (dir) => (m.packageDir ? path.join(dir, m.packageDir) : dir);
  const sourceVersion = getPackageVersion(packageDir(source), m.packageName);
  const oldVersion = getPackageVersion(packageDir(target), m.packageName);
  const entries = m.entries ? fixedEntries(source, m.entries, `Release ${m.targetName}`) : deployableEntries(source);
  assertRequiredConfig(m.targetName, entries, `Release ${m.targetName}`);
  const configMerge = configMergePlan(source, target, entries, m.targetName);
  return { type: m.targetName, source, target, entries, configMerge, sourceVersion, oldVersion };
}
/** Refuse a plan whose targets hold a symbolic link or an unfinished deploy's staging or backup. */
function assertTargetsUntouched(updates) {
  for (const u of updates) {
    for (const name of u.entries) {
      const old = path.join(u.target, name);
      if (existsSync(old)) assertNoSymlinks(old);
    }
    if (existsSync(path.join(u.target, '.yaori-deploy-staging')) || existsSync(path.join(u.target, '.yaori-deploy-backup'))) {
      fail(`Unfinished deploy staging/backup found. Refusing to touch: ${u.target}`);
    }
  }
}
/** v0.8.17.0: the migration as the plan and the report carry it (its steps as text, and the notes for afterwards). */
function publicMigration(migration) {
  return migration?.steps?.length ? { steps: migration.steps.map((step) => step.text), warnings: [...migration.warnings] } : null;
}
function publicPlan(root, updates, dryRun, releaseRoot, migration) {
  return {
    toolVersion: TOOL_VERSION, root, releaseRoot, dryRun, migration: publicMigration(migration), skipped: updates.skipped ?? [],
    updates: updates.map((u) => ({
      type: u.type, target: u.target, fromVersion: u.oldVersion, toVersion: u.sourceVersion,
      characterId: u.identity?.characterId ?? null,
      files: u.entries,
      config: Object.fromEntries(u.entries.filter((name) => MERGED_CONFIG_ENTRIES.has(name)).map((name) => {
        const plan = u.configMerge?.[name];
        return [name, plan
          ? { mode: 'merged', added: plan.added, removed: plan.removed, replaced: plan.replaced, kept: plan.kept }
          : { mode: 'installed-from-release' }];
      })),
    })),
    protected: ['data/', '.env', 'character-local.json', 'node_modules/', 'instanceId', 'tokens',
      'config/independent-characters.json', 'config/independent-character-secrets.cmd'],
  };
}
function withDeployLock(root, fn) {
  const lock = path.join(root, 'deploy', 'data', 'deploy.lock');
  mkdirSync(path.dirname(lock), { recursive: true });
  let fd;
  for (let attempt = 0; attempt < 2; attempt++) {
    try { fd = openSync(lock, 'wx'); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let old;
      try { old = readJson(lock); } catch { fail(`Deployment lock is unreadable: ${lock}`); }
      if (old.tool !== 'Yaori Deploy' || !Number.isSafeInteger(old.pid)) fail(`Unknown lock exists: ${lock}`);
      let alive = false;
      try { process.kill(old.pid, 0); alive = true; } catch (err) { if (err.code === 'EPERM') alive = true; }
      if (alive) fail(`Another Deploy is running (PID ${old.pid}).`);
      rmSync(lock);
    }
  }
  if (fd === undefined) fail('Could not obtain exclusive deployment lock.');
  try {
    writeFileSync(fd, JSON.stringify({ tool: 'Yaori Deploy', pid: process.pid, startedAt: new Date().toISOString() }));
  } finally { closeSync(fd); }
  try { return fn(); } finally { if (existsSync(lock)) rmSync(lock); }
}

/**
 * T296 (a start-all run while an update was changing the programs and the data started them in the middle of it): the update holds the
 * installation as a backup does while it copies (launcher.js holdInstallation), from before its first change until it starts Yaori
 * again or has ended: a start-all waits, any other start is refused. A backup that runs is waited for. `fn` gets the lifecycle whose
 * start lets the installation go first, and holds it again when the start failed: the update is then put back. Until it has ended no backup begins (updateTurn). A folder without a Launcher is not held (assertInstallation refuses it).
 */
function withInstallationHeld(root, lifecycle, fn) {
  if (!existsSync(launcherDir(root))) return fn(lifecycle);
  const turn = waitedFor(() => releaseLauncher().updateTurn(launcherDir(root)));
  let hold;
  const start = (...given) => {
    hold.end();
    try { return lifecycle.start(...given); } catch (e) { hold = installationHold(root); throw e; }
  };
  try {
    hold = installationHold(root);
    return fn({ stop: lifecycle.stop, start });
  } finally {
    hold?.end();
    turn.close();
  }
}
function installationHold(root) {
  return waitedFor(() => releaseLauncher().holdInstallation(launcherDir(root)), 'A backup is still running: the update waits until that has ended.');
}
/** What `take` answers once it answers something; `waiting` is said once it did not twice (a look by another process holds a lock for a moment). */
function waitedFor(take, waiting) {
  for (let misses = 0; ; misses += 1) {
    const got = take();
    if (got) return got;
    if (misses === 1 && waiting) console.log(waiting);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
  }
}

/** T123 (R13): written whole by the migration's one writer (a temporary file, synced, then renamed). */
function writeAtomicJson(file, value) { writeFileWhole(file, `${JSON.stringify(value, null, 2)}\n`); }
/** The Launcher's command line: `from`'s launcher.js, --shutdown to stop, and --base when it works on another installation. */
function launcherArgs(root, action, from) {
  const base = samePath(from, root) ? [] : ['--base', launcherDir(root)];
  return [path.join(launcherDir(from), 'launcher.js'), ...(action === 'stop' ? ['--shutdown'] : []), ...base];
}
/**
 * The launcher stops and starts Yaori on Windows, Linux and macOS (T267). T196: `from` is the folder whose Launcher does it: the installation's
 * own (the start, and the stop before the migration), or the release's, which then works on the installation (--base).
 */
function launcherCommand(root, action, from = root, screens = []) {
  if (!['win32', 'linux', 'darwin'].includes(process.platform)) fail('Deploy runtime shutdown/start is supported on Windows, Linux and macOS; dry-run works on other OSes.');
  const args = launcherArgs(root, action, from);
  const opts = { cwd: path.dirname(args[0]), encoding: 'utf8', windowsHide: true,
    // The launcher waits up to 30 minutes for programs still thinking (a long model call) to stop.
    timeout: 2_100_000, maxBuffer: 8 * 1024 * 1024,
    ...startAgainEnv(screens, action) };
  const result = spawnSync(process.execPath, args, opts);
  if (result.error || result.status !== 0) {
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trim();
    fail(`Launcher ${action} failed: ${result.error?.message ?? `exit ${result.status}`}\n${output}`);
  }
  if (action !== 'stop') return undefined;
  const found = releaseLauncher().stopFoundRunning(result.stdout ?? '');
  return { wasRunning: found.running, screens: found.screens };
}
/**
 * T287: a start here follows the update's stop: the screens that stop found running (AI Model Activity, Heaven's Door, D4C) start too.
 * T305: it is Deploy's own start of an update (YAORI_AFTER_UPDATE=deploy): with no record of the license consent the Launcher asks
 * (Windows) and, refused, starts nothing but ends 0 (the update is done; it is not undone for that), keeping the answer for the next
 * start of the same update (launcher.js startRefusal).
 */
function startAgainEnv(screens, action) {
  if (action === 'stop') return {};
  return { env: { ...process.env, YAORI_AFTER_UPDATE: 'deploy', ...(screens.length ? { YAORI_START_AGAIN: screens.join(',') } : {}) } };
}
/**
 * T305 (an update from the screen did not start Yaori again: the update is run by the Launcher of the version before, whose start of
 * the updated Yaori names no update, and the start was refused for want of a consent record): a Yaori updated here gets the mark of
 * an update's start, which its Launcher takes at its next start, Deploy's own or the update window's (launcher.js updateStart: the
 * window asks on Windows; not answered, it starts and the next start-all asks).
 */
function markUpdateStart(root) {
  const file = path.join(launcherDir(root), releaseLauncher().AFTER_UPDATE_FILE);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileWhole(file, `${new Date().toISOString()}\n`); // the time it was left, as text
}
/**
 * T287: the Launcher of this release, which reads a stop's output (stopFoundRunning: whether anything ran, and the screens among it). The stop before
 * the migration is the installation's own (older) Launcher's; its TARGET lines are read the same, so the screens it found running
 * start again after the update too.
 */
function releaseLauncher() { return createRequire(import.meta.url)(path.join(launcherDir(DEFAULT_RELEASE_ROOT), 'launcher.js')); }

// Files Deploy writes into a Character's data/ (only a Concierge's or Butler's guide documents), while the system is
// stopped, inside the journal: every file it replaces is moved into the deploy backup first, so a rollback puts it back.
const DATA_ENTRY_RE = /^data\/rag\/files\/[A-Za-z0-9_-]{1,64}\.(?:md|txt)$/u;
/** v0.8.15.0: the IDs of a Concierge's or Butler's two RAG documents (akane-chat/src/concierge.ts). */
const GUIDE_RAG_FILES = { 'akanechat-user-guide': 'USER-GUIDE.md', 'akanechat-roadmap': 'ROADMAP.md' };
/**
 * v0.8.14.0 / v0.8.15.0 / v0.8.15.0: the Concierges and Butlers Akane Chat has added (akane-chat/data/concierges.json,
 * butlers.json) and the User Guide and Roadmap of their language in this release (v0.8.23.5: the release's own
 * docs/<locale>/, install-layout docsDir; there is no copy under akane-chat/assets).
 * Only Deploy gives a Character its new guide: it replaces their RAG documents of these IDs; nothing else changes.
 */
/** For the entry: the documents of a Character's RAG index (the reason is thrown). */
// v0.8.22.3: each document's ID and file too (one whose ID or file was of another type was passed over: its guide was not renewed)
const ragIndexOf = storedShape({ documents: [{ id: 'string', file: 'string' }] });
function ragDocumentsOf(value) { return ragIndexOf(value).documents; }
export function conciergeGuides(root, releaseRoot) {
  const guides = new Map();
  const offered = [];
  for (const { record } of GUIDE_KINDS) {
    // v0.8.20.18 (R10): none only when Akane Chat has no such record; one that cannot be read stops the update (it was "no Concierge")
    offered.push(...Object.entries(storedJson(path.join(serverDir(root, SERVER_DIRS.akaneChat), 'data', record), offeredOf) ?? {}));
  }
  for (const [locale, entry] of offered) {
    if (!LOCALE_FOLDER_PATTERN.test(locale) || typeof entry?.instanceId !== 'string' || !IC_ID_PATTERN.test(entry.instanceId)) continue;
    // The language's own documents (akane-chat/src/concierge.ts guideDocuments); a Concierge of a language this release
    // has no documents for (the dialects, zh-HK) simply finds none, so it keeps its documents.
    const dir = docsDir(releaseRoot, locale);
    const texts = {};
    for (const [id, name] of Object.entries(GUIDE_RAG_FILES)) if (isFile(path.join(dir, name))) texts[id] = requiredStoredText(path.join(dir, name));
    if (Object.keys(texts).length) guides.set(entry.instanceId, { locale, texts });
  }
  return guides;
}
/** The RAG files to rewrite in a Character's folder (only documents of those IDs it has, and only when they differ). */
function planConciergeRag(target, texts) {
  const writes = {};
  // v0.8.20.18 (R10): nothing to rewrite only when the Character has no index; one that cannot be read stops the update
  for (const document of storedJson(path.join(target, 'data', 'rag', 'index.json'), ragDocumentsOf) ?? []) {
    const text = texts[document.id];
    if (text === undefined || !/^[A-Za-z0-9_-]{1,64}\.(?:md|txt)$/u.test(document.file)) continue;
    const entry = `data/rag/files/${document.file}`;
    if (storedText(path.join(target, entry)) !== text) writes[entry] = text; // none: written new
  }
  return writes;
}
function applyDataWrites(step) {
  for (const entry of step.dataEntries) {
    const current = path.join(step.target, entry);
    if (!existsSync(current)) continue;
    const saved = path.join(step.backup, entry);
    mkdirSync(path.dirname(saved), { recursive: true });
    placeWrittenSync(current, saved);
  }
  for (const [entry, content] of Object.entries(step.dataWrites ?? {})) {
    writeFileWhole(path.join(step.target, entry), content);
  }
}
function rollbackData(step) {
  for (const entry of [...(step.dataEntries ?? [])].reverse()) {
    const dest = path.join(step.target, entry);
    const saved = path.join(step.backup, entry);
    if (step.dataOriginal?.[entry]) {
      if (existsSync(saved)) { if (existsSync(dest)) rmSync(dest, { recursive: true, force: true }); placeWrittenSync(saved, dest); }
    } else if (existsSync(dest)) rmSync(dest, { recursive: true, force: true });
  }
}

function stageUpdates(updates, id) {
  const staged = [];
  try {
    for (const update of updates) {
      const stage = path.join(update.target, `.yaori-deploy-staging-${id}`);
      const backup = path.join(update.target, `.yaori-deploy-backup-${id}`);
      mkdirSync(stage);
      staged.push({ ...update, stage, backup,
        original: Object.fromEntries(update.entries.map((e) => [e, existsSync(path.join(update.target, e))])) });
      for (const entry of update.entries) {
        const dest = path.join(stage, entry);
        mkdirSync(path.dirname(dest), { recursive: true });
        if (update.configMerge?.[entry]) {
          writeFileSync(dest, update.configMerge[entry].content, { encoding: 'utf8', flag: 'wx' });
          continue;
        }
        cpSync(path.join(update.source, entry), dest, { recursive: true, dereference: false, force: false, errorOnExist: true });
      }
    }
  } catch (e) {
    for (const s of staged) if (existsSync(s.stage)) rmSync(s.stage, { recursive: true, force: true });
    throw e;
  }
  return staged;
}
/**
 * v0.8.18.8 (an update stopped with "EBUSY: resource busy or locked, rename" of servers/local/setup to its backup): on Windows a folder that a running process has as its current folder cannot be renamed,
 * moved or removed, although everything in it can. Ollama (and Docker Desktop) started by the local servers' setups kept
 * servers/local/setup as theirs until 0.8.18.7 (local-server-setup.js startDetached), and they are not Yaori's to stop.
 * So an entry is moved whole when it can be, and else, being a folder, one item at a time (the folder itself stays, empty);
 * a release's entry is put into such a folder item by item. The rollback does the same. `ops` (tests) is { rename, rmdir }.
 */
const FS_OPS = { rename: placeWrittenSync, rmdir: rmdirSync };
const isRealDirectory = (p) => { try { return lstatSync(p).isDirectory(); } catch { return false; } };
/** Moves `from` to `to` (which must not exist); a folder in use is emptied into `to` instead. */
function moveOut(from, to, ops = FS_OPS) {
  try { ops.rename(from, to); }
  catch (error) {
    if (!HELD_CODES.has(error?.code) || !isRealDirectory(from)) throw error;
    mkdirSync(to, { recursive: true });
    for (const name of readdirSync(from)) moveOut(path.join(from, name), path.join(to, name), ops);
  }
}
/** Puts `from` at `to`: renamed when `to` is not there; into a folder left there (in use) item by item, then `from` removed. */
function moveIn(from, to, ops = FS_OPS) {
  if (!existsSync(to)) { ops.rename(from, to); return; }
  if (!isRealDirectory(from) || !isRealDirectory(to)) throw new Error(`Cannot put ${from} at ${to}: it is already there.`);
  for (const name of readdirSync(from)) moveIn(path.join(from, name), path.join(to, name), ops);
  ops.rmdir(from);
}
/** Removes `target`; a folder in use (and the folders above it inside `target`) stays, emptied. */
function removeTree(target, ops = FS_OPS) {
  if (!isRealDirectory(target)) { rmSync(target, { force: true }); return; }
  for (const name of readdirSync(target)) removeTree(path.join(target, name), ops);
  try { ops.rmdir(target); } catch (error) { if (!HELD_CODES.has(error?.code) && error?.code !== 'ENOTEMPTY') throw error; }
}
function rollbackOne(update, ops, note) {
  rollbackData(update);
  for (const entry of [...update.entries].reverse()) restoreEntry(update, entry, ops, note);
}
/**
 * One entry put back. v0.8.19.186 (a static analysis: an entry in use, moved out item by item, that failed half way had what was still
 * in place deleted before its backup came back): an entry whose move out finished (`outDone`, in the journal) holds only the release's
 * items, which are removed before the backup comes back; one whose move out did not finish still holds the rest of the old items, and
 * the moved ones are put back beside them.
 */
function restoreEntry(update, entry, ops, note) {
  const dest = path.join(update.target, entry);
  const original = path.join(update.backup, entry);
  if (!update.original[entry]) { removeNewEntry(update, entry, dest, ops); return; }
  if (!existsSync(original)) return;
  clearRelease(update, entry, dest, ops, note);
  moveIn(original, dest, ops);
}
/**
 * v0.8.19.222 (static analysis of 0.8.19.221, 01): the release's items of an entry moved out whole are removed once, and the journal
 * says so (`cleared`) before the old items come back (v0.8.18.8: a folder in use stays, empty). A rollback cut while it put a folder
 * in use back item by item used to remove, at its next try, the old items it had already put back, and only the rest came back.
 */
function clearRelease(update, entry, dest, ops, note) {
  const cleared = update.cleared ?? [];
  if (!existsSync(dest) || !movedOutWhole(update, entry) || cleared.includes(entry)) return;
  removeTree(dest, ops);
  update.cleared = [...cleared, entry];
  note();
}
/** v0.8.20.1: by the journal's list alone (a journal written before the swap has none yet: nothing has moved out). */
function movedOutWhole(update, entry) { return (update.outDone ?? []).includes(entry); }
function removeNewEntry(update, entry, dest, ops) {
  if (!existsSync(path.join(update.stage, entry)) && existsSync(dest)) removeTree(dest, ops);
}
/** `note` writes the journal when an entry's release items are cleared (clearRelease). */
function rollback(staged, ops, note) {
  const errors = [];
  for (const s of [...staged].reverse()) {
    try { rollbackOne(s, ops, note); } catch (e) { errors.push(`${s.target}: ${e.message}`); }
  }
  if (errors.length) fail(`Rollback was incomplete. Transaction journal has been retained: ${errors.join('; ')}`);
}
/** v0.8.19.202: every step starts with an empty list of finished moves (in the journal before the first item moves). */
function emptyMoveLists(staged) { for (const s of staged) s.outDone = []; }
/** v0.8.19.186: the entry's move out finished; the journal says so before the release's items go in. */
function markMovedOut(journalFile, journal, staged, step, entry) {
  step.outDone.push(entry);
  journal.steps = journalSteps(staged);
  writeAtomicJson(journalFile, journal);
}
function cleanup(staged) {
  for (const s of staged) {
    if (existsSync(s.stage)) rmSync(s.stage, { recursive: true, force: true });
    if (existsSync(s.backup)) rmSync(s.backup, { recursive: true, force: true });
  }
}
function journalSteps(staged) {
  // v0.8.19.186: outDone, the entries whose move out finished (restoreEntry); v0.8.19.222: cleared, those a rollback cleared (clearRelease)
  return staged.map(({ type, target, entries, stage, backup, original, outDone, cleared, dataEntries, dataOriginal }) =>
    ({ type, target, entries, stage, backup, original, outDone, cleared, ...(dataEntries?.length ? { dataEntries, dataOriginal } : {}) }));
}
/**
 * A step's target is inside the installation. v0.8.19.186 (a static analysis: the update's own journal was refused, so an interrupted
 * update could never be recovered): the product's root files (PRODUCT_ROOT_TYPE) have the installation's root itself as their target.
 */
function assertSafeTarget(root, step) {
  const rel = path.relative(root, step.target);
  const rootStep = rel === '' && step.type === PRODUCT_ROOT_TYPE;
  if (rel.startsWith('..') || path.isAbsolute(rel) || (rel === '' && !rootStep)) fail(`Unsafe transaction target: ${step.target}`);
  if (step.outDone !== undefined && (!Array.isArray(step.outDone) || step.outDone.some((name) => !step.entries.includes(name)))) fail('Unsafe transaction entry.');
}
/** v0.8.19.222: the entries a rollback cleared are entries of the step. */
function assertSafeCleared(step) {
  if (step.cleared !== undefined && (!Array.isArray(step.cleared) || step.cleared.some((name) => !step.entries.includes(name)))) fail('Unsafe transaction entry.');
}
/** A step of a journal left behind: one this version wrote, touching only what an update manages. */
function assertJournalStep(root, journal, file, step) {
  // v0.8.20.1: from the swap on, every step has its list of finished moves (v0.8.19.202); a journal without it is not one of
  // this version and is not recovered from (it was read as "moved out whole").
  if (journal.state !== 'prepared' && !Array.isArray(step.outDone)) fail(`Unrecognized pending deploy journal (a step has no list of finished moves): ${file}`);
  assertSafeTarget(root, step);
  assertSafeCleared(step);
  if (step.stage !== path.join(step.target, `.yaori-deploy-staging-${journal.id}`) || step.backup !== path.join(step.target, `.yaori-deploy-backup-${journal.id}`)) fail('Unsafe transaction directory.');
  if (!Array.isArray(step.entries) || step.entries.some((name) => !isManagedEntry(name))) fail('Unsafe transaction entry.');
  if (step.dataEntries !== undefined && (step.type !== 'Independent Character' || !Array.isArray(step.dataEntries)
    || step.dataEntries.some((name) => typeof name !== 'string' || !DATA_ENTRY_RE.test(name)))) fail('Unsafe transaction data entry.');
}
/** T123: the migration's backup a journal names is the one of its update (.yaori-migration-backup-<id> in the installation). */
function assertJournalMigration(root, journal) {
  if (journal.migrationBackup !== undefined && journal.migrationBackup !== migrationBackupDir(root, journal.id)) fail('Unsafe transaction directory.');
}
/** The programs of an update left behind: rolled back, or (committed) only cleaned up. Answers its migration's backup when committed (kept, not put back). */
function restorePreviousPrograms(root, file, lifecycle, ops) {
  const journal = readJson(file);
  if (journal.schemaVersion !== 1 || journal.root !== root || !Array.isArray(journal.steps)) fail(`Unrecognized pending deploy journal: ${file}`);
  for (const step of journal.steps) assertJournalStep(root, journal, file, step);
  assertJournalMigration(root, journal);
  if (journal.state === 'committed') {
    cleanup(journal.steps);
    return journal.migrationBackup ?? null;
  }
  lifecycle.stop(root);
  rollback(journal.steps, ops, () => writeAtomicJson(file, journal));
  cleanup(journal.steps);
  return null;
}
/**
 * A run cut off: its programs are rolled back (journal), then the migration's backup it left is put back (T123), so the old programs
 * have the data as it was. A committed update's backup is only removed. The journal goes last.
 */
function restorePreviousTransaction(root, lifecycle, ops = FS_OPS) {
  const file = path.join(root, TRANSACTION_FILE);
  const committedBackup = existsSync(file) ? restorePreviousPrograms(root, file, lifecycle, ops) : null;
  recoverMigrationBackups(root, committedBackup);
  if (existsSync(file)) rmSync(file);
}
/**
 * The plan (the check): what the update would change. v0.8.17.0: when the installation needs a migration (migration.js), the
 * plan is that migration: the programs are planned after it (`updates` is empty and `migration` is set). Otherwise the plan is
 * the update (`migration` is null). `options.migration` (tests): `steps` in place of the release's migration steps.
 */
export function planDeployment(argv = process.argv.slice(2), { releaseRoot = DEFAULT_RELEASE_ROOT, migration: migrationOptions } = {}) {
  const { root, dryRun } = parseArgs(argv);
  assertInstallation(root, releaseRoot);
  return migrationOrProgramsPlan(root, dryRun, releaseRoot, planMigration(root, releaseRoot, migrationOptions));
}
/** The plan of the migration when there is one to do, else of the programs. */
function migrationOrProgramsPlan(root, dryRun, releaseRoot, migration) {
  if (migration.steps.length) return publicPlan(root, [], dryRun, releaseRoot, migration);
  const updates = buildPlan(root, releaseRoot);
  checkConciergeData(root, releaseRoot, updates);
  return publicPlan(root, updates, dryRun, releaseRoot, null);
}
/**
 * v0.8.17.0: the migration comes first, with the installation stopped by its own Launcher (v0.8.17.1: the steps that
 * Launcher needs before it can stop come before the stop). T196: only this stop is the installed Launcher's: it reads the
 * installation as it was before the migration (0.8.23.66 asked it to stop again after the migration had renamed what it reads to
 * Yaori's names, and the update failed with the installation half renamed). T123 (Y52-01): every write is kept in `backup`; a
 * failure in the migration (or in that stop) puts back what it wrote and stops the update before anything of the programs has begun.
 * Answers the migration done and that stop (null when there was nothing to do).
 */
function migrateFirst(root, releaseRoot, lifecycle, migrationOptions, backup) {
  try {
    const { steps, stop } = migrateInstallation(root, releaseRoot, migrationOptions, { backup, stop: () => lifecycle.stop(root, root) });
    return { migration: { steps, warnings: [] }, stop };
  } catch (e) { putMigrationBack(root, backup, e); throw e; }
}
/** T123 (Y52-01): what the migration wrote is put back (a failed migration, or an update that failed after it). */
function putMigrationBack(root, backup, e) {
  try { restoreMigrationBackup(root, backup.dir); } catch (restoreError) {
    fail(`Deploy failed and the migration could not be put back (its backup is kept for the next run): ${restoreError.message}; original error: ${e.message}`);
  }
}
/** Whether any of these stops found the installation running (it is started again at the end then). */
const wasRunning = (...stops) => stops.some((stop) => Boolean(stop?.wasRunning));
/** T287: the screens any of these stops found running (the start after the update starts them again). */
const screensAgain = (...stops) => [...new Set(stops.filter((stop) => stop?.screens).flatMap((stop) => stop.screens))]; // a stop that did not run has none
/**
 * v0.8.20.18 (R10): what the update will read of the Concierges (Akane Chat's records of them, their RAG indexes) is read at the
 * check too: a file that cannot be read stops the check, before anything is stopped. Nothing is kept of it here (the update
 * reads them after the programs have stopped).
 */
function checkConciergeData(root, releaseRoot, updates) {
  const concierges = conciergeGuides(root, releaseRoot);
  for (const update of updates) {
    const concierge = concierges.get(update.identity?.instanceId);
    if (concierge) planConciergeRag(update.target, concierge.texts);
  }
}
/**
 * v0.8.22.8 (the update's body, 22, in units of meaning; nothing of what they do or of their order is changed). The Concierges'
 * guides: a Concierge or Butler among the staged Characters gets this release's User Guide and Roadmap (v0.8.15.0: its RAG
 * documents of those IDs); what will be written is put into its step and named in the report.
 */
function planGuideWrites(staged, concierges, report) {
  for (const s of staged) {
    if (s.type !== 'Independent Character') continue;
    const concierge = concierges.get(s.identity?.instanceId);
    const guideWrites = concierge ? planConciergeRag(s.target, concierge.texts) : {};
    const entries = Object.keys(guideWrites);
    if (!entries.length) continue;
    report.concierges = [...(report.concierges ?? []), { target: s.target, locale: concierge.locale }];
    s.dataEntries = entries;
    s.dataOriginal = Object.fromEntries(entries.map((e) => [e, existsSync(path.join(s.target, e))]));
    s.dataWrites = guideWrites;
  }
}
/** The swap: each step's installed entries move out into its backup (each move noted in the journal), the staged ones move in, then its data writes. */
function swapPrograms(staged, journalFile, journal, fsOps) {
  for (const s of staged) {
    mkdirSync(s.backup);
    for (const entry of s.entries) {
      if (s.original[entry]) {
        mkdirSync(path.dirname(path.join(s.backup, entry)), { recursive: true });
        moveOut(path.join(s.target, entry), path.join(s.backup, entry), fsOps); // v0.8.18.8: a folder in use is emptied instead
        markMovedOut(journalFile, journal, staged, s, entry); // v0.8.19.186
      }
      mkdirSync(path.dirname(path.join(s.target, entry)), { recursive: true });
      moveIn(path.join(s.stage, entry), path.join(s.target, entry), fsOps);
    }
    if (s.dataEntries?.length) { mkdirSync(s.backup, { recursive: true }); applyDataWrites(s); }
  }
}
/** An update that failed after the programs were stopped: stopped again, then rolled back. The system is left stopped rather than risk launching unverified code. */
function undoStoppedUpdate(e, root, lifecycle, staged, journalFile, journal, fsOps) {
  try { lifecycle.stop(root); } catch (stopError) {
    fail(`Deploy failed and shutdown before rollback failed. Journal retained. Deploy error: ${e.message}; stop error: ${stopError.message}`);
  }
  try { rollback(staged, fsOps, () => { journal.steps = journalSteps(staged); writeAtomicJson(journalFile, journal); }); } catch (rollbackError) {
    fail(`Deploy failed; ${rollbackError.message}; original error: ${e.message}`);
  }
}
/**
 * The programs' part of the update, after the migration: planned, staged, swapped inside the journal (which names the migration's
 * backup, T123), Yaori started again when it was running. `run` holds what a failure has to undo (the staged steps, the journal, whether
 * the release's Launcher stopped it).
 */
function updatePrograms(root, releaseRoot, lifecycle, current, migrated, run, fsOps) {
  const updates = buildPlan(root, releaseRoot);
  const report = publicPlan(root, updates, false, releaseRoot, migrated.migration);
  run.staged = stageUpdates(updates, run.id);
  const { staged, journal, journalFile } = run;
  journal.steps = journalSteps(staged);
  writeAtomicJson(journalFile, journal);
  const stopResult = current.stop(root);
  run.stopped = true;
  const restart = wasRunning(stopResult, migrated.stop); // also when the migration's stop found it running
  planGuideWrites(staged, conciergeGuides(root, releaseRoot), report);
  // v0.8.19.202: every step's list of finished moves is in the journal (empty) before the first item moves. It used to be
  // set after the journal was written, so an update cut during the first entry's item-by-item move left a journal without
  // the list, which the recovery read as "moved out whole" and removed what was still in place.
  emptyMoveLists(staged);
  journal.steps = journalSteps(staged);
  journal.state = 'swapping';
  writeAtomicJson(journalFile, journal);
  swapPrograms(staged, journalFile, journal, fsOps);
  journal.state = 'applied';
  writeAtomicJson(journalFile, journal);
  markUpdateStart(root); // T305: before the start, Deploy's own or whoever updates it
  if (restart) lifecycle.start(root, screensAgain(stopResult, migrated.stop));
  journal.state = 'committed';
  writeAtomicJson(journalFile, journal);
  return { report, restart };
}
/**
 * A failed update: the programs rolled back (when the release's Launcher had stopped them; a rollback that fails keeps the journal
 * and the migration's backup for the next run), then the migration put back (T123: the old programs never keep data of the new
 * shape), then the staging and the journal removed.
 */
function undoFailedUpdate(e, root, current, run, fsOps, restartOld) {
  if (run.stopped) undoStoppedUpdate(e, root, current, run.staged, run.journalFile, run.journal, fsOps);
  putMigrationBack(root, run.backup, e);
  cleanup(run.staged);
  if (existsSync(run.journalFile)) rmSync(run.journalFile);
  if (!run.stopped) restartOld(e);
}
/**
 * A50-01: an update whose programs' plan fails after its migration (say, the merged models.json would not pass the start check)
 * has changed no program: with the migration put back the installation is as it was, so the Yaori the migration's stop found
 * running is started again by its own Launcher (only a failure after the programs were stopped leaves it stopped).
 */
function restartAfterMigrationUndone(root, lifecycle, migrated) {
  return (e) => {
    if (!migrated.migration.steps.length || !wasRunning(migrated.stop)) return;
    // T287: not given the screens: the Launcher is the installation's own (older) one, which does not read YAORI_START_AGAIN and would
    // hand it on to the programs it starts (Akane Chat gives it to the next update's start-all). The version before is back, as it ran.
    try { lifecycle.start(root, []); } catch (startError) {
      fail(`${e.message} The migration was put back, but Yaori could not be started again: ${startError.message}`);
    }
  };
}
/** The update. `options.migration` (tests): `steps` in place of the release's migration steps (migration.js MIGRATION_STEPS). */
export function runDeployment(argv = process.argv.slice(2), lifecycle = { stop: (root, from) => launcherCommand(root, 'stop', from), start: (root, screens) => launcherCommand(root, 'start', root, screens) }, { releaseRoot = DEFAULT_RELEASE_ROOT, migration: migrationOptions, fsOps = FS_OPS } = {}) {
  const { root, dryRun } = parseArgs(argv);
  if (dryRun) return planDeployment(argv, { releaseRoot, migration: migrationOptions });
  // T196: past the migration the installation is in this release's form, which the release's Launcher reads (the installed one
  // may be older: of 0.8.23.58 and before it reads the names of before); so every other stop is the release's Launcher's, on the installation.
  const current = { stop: (target) => lifecycle.stop(target, releaseRoot) };
  return withDeployLock(root, () => withInstallationHeld(root, lifecycle, (held) => {
  // A crash during code swap (or during the migration) can be resolved on the next invocation.
  restorePreviousTransaction(root, current, fsOps);
  assertInstallation(root, releaseRoot);
  const id = randomBytes(8).toString('hex');
  const backup = openMigrationBackup(root, id);
  const migrated = migrateFirst(root, releaseRoot, held, migrationOptions, backup);
  const journalFile = path.join(root, TRANSACTION_FILE);
  const run = { id, backup, journalFile, staged: [], stopped: false,
    journal: { schemaVersion: 1, id, root, state: 'prepared', steps: [], ...(migrated.migration.steps.length ? { migrationBackup: backup.dir } : {}) } };
  let done;
  try { done = updatePrograms(root, releaseRoot, held, current, migrated, run, fsOps); } catch (e) {
    undoFailedUpdate(e, root, current, run, fsOps, restartAfterMigrationUndone(root, held, migrated));
    throw e;
  }
  // Post-commit cleanup is retryable; do not undo committed code if cleanup alone fails.
  cleanup(run.staged);
  removeMigrationBackup(backup);
  rmSync(journalFile);
  const reportDir = path.join(root, 'deploy', 'data');
  mkdirSync(reportDir, { recursive: true });
  writeAtomicJson(path.join(reportDir, 'deploy-latest.json'), { ...done.report, deployedAt: new Date().toISOString(), autoRestarted: done.restart });
  return { ...done.report, autoRestarted: done.restart };
  }));
}

/** v0.8.22.8 (reportLines, 20, in units of meaning): the lines of one updated program: its versions, and what the merge of each of its settings files changed. */
function updateLines(item) {
  const lines = [`  ${item.type === 'Independent Character' ? 'Character' : item.type}: ${item.characterId ?? ''} ${item.fromVersion ?? "(new)"} -> ${item.toVersion}`];
  for (const [name, plan] of Object.entries(item.config ?? {})) {
    if (plan.mode !== 'merged') continue;
    const file = name.slice('config/'.length);
    if (plan.added.length) lines.push(`    ${file} added: ${plan.added.join(', ')}`);
    if (plan.removed.length) lines.push(`    ${file} removed: ${plan.removed.join(', ')}`);
    if (plan.replaced.length) lines.push(`    ${file} reset to release value (type changed): ${plan.replaced.join(', ')}`);
    if (plan.kept.length) lines.push(`    ${file} user-added entries kept: ${plan.kept.join(', ')}`);
  }
  return lines;
}
/** v0.8.17.0: the migration, when the installation needs one (the plan lists it instead of the programs, which are planned after it). */
function migrationReportLines(result) {
  const lines = migrationLines(result.migration, { done: !result.dryRun });
  if (result.dryRun && result.migration) lines.push('The programs are checked and updated after the migration (the update does both).');
  return lines;
}
/** Human-readable plan / result lines (shared by the command line and the deploy window log). */
export function reportLines(result) {
  const lines = [];
  lines.push(`Yaori Deploy v${TOOL_VERSION} - ${result.dryRun ? 'PLAN ONLY' : 'COMPLETED'}`);
  lines.push(`Release: ${result.releaseRoot}`);
  lines.push(`Target: ${result.root}`);
  if (result.skipped?.length) lines.push(`  not installed (skipped): ${result.skipped.join(', ')}`);
  lines.push(...migrationReportLines(result));
  for (const item of result.updates) lines.push(...updateLines(item));
  for (const concierge of result.concierges ?? []) lines.push(`  ${/^butler-/u.test(path.basename(concierge.target)) ? 'Butler' : 'Concierge'} (${concierge.locale}): User Guide and Roadmap of this release written into its RAG documents (${concierge.target})`);
  if (!result.dryRun) lines.push(`Restarted: ${result.autoRestarted ? 'yes' : 'no (system was already stopped)'}`);
  return lines;
}

const invokedAsMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedAsMain) {
  try {
    const result = runDeployment();
    for (const line of reportLines(result)) console.log(line);
  } catch (error) {
    console.error(`ERROR: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
