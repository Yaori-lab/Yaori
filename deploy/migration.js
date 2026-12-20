// The migration of an installed Yaori, as a part of Deploy. A migration changes what the update's own merge keeps as the
// user left it (for example a value of an installed config/models.json that a release has to change once). It never goes into
// the product's own programs, only into deploy/, which the update uses from the release and never installs. The check of the
// update (plan) reports whether a migration is needed and what it would do; the update does it first, after the one
// confirmation, then updates the programs as always. Every step is planned only when its condition still holds, so a migration
// that stopped half way continues on the next run, and an installation that needs nothing gets no step and no note.
//
// v0.8.19.211: the steps for the installations of 0.8.19.207 and before are gone (every installation of 0.8 runs a later
// version). What stays is the frame: the plan (MIGRATION_STEPS), the actions a step may take (STEP_ACTIONS), the lines of the
// report, and the helpers a step of a later release uses, such as modelsFileSteps for a change of config/models.json.
// A new step: a function (root, releaseRoot) => steps, added to MIGRATION_STEPS, with its test in deploy/test.
// v0.8.22.13: the frame is back (it was taken out in 0.8.22.8): from 0.9 an update has to be able to bring an installation's
// files to what a release needs. It holds no step for the data of 0.8: MIGRATION_STEPS is empty.
import { cpSync, copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { launcherDir, charactersDir, characterSourceDir, serverDir, SERVER_DIRS } from './install-layout.cjs';
import { storedJson, storedJsonOf, storedObject, storedText } from './stored-file.cjs';

const exists = (p) => existsSync(p);
const isDir = (p) => exists(p) && statSync(p).isDirectory();
const isFile = (p) => exists(p) && statSync(p).isFile();

/** A JSON object read from a file, or null when there is no such file. v0.8.20.18 (R10): one that cannot be read, or is no object, is an error naming it (it was null). */
export function readJsonSoft(file) { return storedJson(file, storedObject); }
/** Whether a version ("0.8.18.12", "0.8.15.152.1") is older than another, part by part. */
export function versionBefore(version, than) {
  const a = String(version).split('.').map(Number), b = String(than).split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const x = a[i] ?? 0, y = b[i] ?? 0; if (x !== y) return x < y; }
  return false;
}
/** IC-Source and every installed Character (a folder of independent-characters with its character-local.json). */
export function characterProgramDirs(root) {
  const dirs = [characterSourceDir(root)];
  const characters = charactersDir(root);
  for (const name of isDir(characters) ? readdirSync(characters) : []) {
    const dir = path.join(characters, name);
    if (!name.startsWith('.') && isFile(path.join(dir, 'character-local.json'))) dirs.push(dir);
  }
  return dirs;
}
/**
 * The steps that change config/models.json of IC-Source and every Character whose installed program (its package.json) is
 * older than `before`, once. `change(models, modelsFile)` edits the parsed file in place and returns the step's text, or null
 * when that file needs nothing.
 */
export function modelsFileSteps(root, before, change) {
  const steps = [];
  for (const dir of characterProgramDirs(root)) {
    const pkg = readJsonSoft(path.join(dir, 'package.json'));
    if (typeof pkg?.version !== 'string' || !versionBefore(pkg.version, before)) continue;
    const modelsFile = path.join(dir, 'config', 'models.json');
    const models = readJsonSoft(modelsFile);
    if (!Array.isArray(models?.models)) continue;
    const text = change(models, modelsFile);
    if (text) steps.push({ text, write: [modelsFile, `${JSON.stringify(models, null, 2)}\n`] });
  }
  return steps;
}

/**
 * T157 (0.8.23.36.4: Krea 2 is drawn on this PC, Krea 2 Turbo of the local image server; the image models by Krea's API key are
 * gone): the installed models.json of 0.8.23.32.1 to 0.8.23.35.2 holds the shipped image models of the provider "krea"
 * (krea-2-medium, krea-2-large), which the update keeps as the user's (an id the release does not have) and the programs no longer
 * read (an unknown provider is an error). They are removed, with their ids in the AI models' imageModel and imageFallback (an
 * imageModel that named one is taken away: the AI model's image model is then the default order's first).
 */
export const KREA_REMOVED_IN = '0.8.23.36.4';
export function removeKreaImageModels(root) {
  return modelsFileSteps(root, KREA_REMOVED_IN, (models, file) => {
    const ids = new Set((Array.isArray(models.imageModels) ? models.imageModels : []).filter((entry) => entry?.provider === 'krea').map((entry) => entry.id));
    if (!ids.size) return null;
    models.imageModels = models.imageModels.filter((entry) => !ids.has(entry.id));
    for (const model of models.models) {
      if (ids.has(model.imageModel)) delete model.imageModel;
      if (Array.isArray(model.imageFallback)) model.imageFallback = model.imageFallback.filter((id) => !ids.has(id));
    }
    return `remove the image models of Krea's API (${[...ids].join(', ')}) from ${file}: Krea 2 is the local image server's Krea 2 Turbo`;
  });
}

/**
 * T184 (0.8.23.59, T140: the product is Yaori; Akane Chat is the chat's name): the internal names the programs of 0.8.23.58 and
 * before wrote into the installation are written with Yaori's names, as the programs of this release read them. Each file is
 * read through the stored-file entrance (one that cannot be read stops the update) and changed as text, keeping its layout:
 * - every program's .env, config/*.json and config/*.cmd (Akane Chat's independent-character-secrets.cmd holds each Character's
 *   token by its name), and servers/local/launch.json: the keys AKANE_* (YAORI_*; AKANE_CHAT_* is the
 *   chat's and stays), the protocol akane-independent-character (yaori-independent-character) and the local servers' paths
 *   /akane-images, /akane-balancer, /akane-image-server, /akane-standby (/yaori-…);
 * - every program's package.json: its name (akane-launcher → yaori-launcher and the others; akane-chat stays);
 * - D4C's data/*.json (the ledger and the job): akaneId (yaoriId) and the value "akane" of merged, merge, card and birthDateSource, and a failure's code akaneRefused (yaoriRefused)
 *   (the Yaori side of a migration: "yaori");
 * - T197 (0.8.23.69; 0.8.23.59 to 0.8.23.68.1 left it, and every Character stopped at its start): each Character's runtime outbox,
 *   data/runtime-outbox/<ID>/state.json: the protocol of the outbox and of each event kept in it (yaori-independent-character/1).
 */
// The product's own names of before, each whole (a Character whose ID is akane keeps its own keys, AKANE_<PROVIDER>_API_KEY).
const PRODUCT_ENV = '(?:BACKUP_SCHEDULED|CHARACTER_ID|CHARACTER_INSTANCE_ID|CHARACTER_OWNER_ID|CHARACTER_PORT|CHARACTER_TOKEN|CHARACTER_[A-Z0-9_]+_TOKEN|CONSOLE_LOG_MAX_BYTES|CONSOLE_LOG_ROLL_RETRY_MS|EXIT|HIDDEN_CONSOLE|INDEPENDENT_CHARACTERS_DIR|INDEPENDENT_CHARACTER_PROTOCOL|INSTALLER|MISSKEY_CONNECT|MISSKEY_DOMESTIC_JP|MISSKEY_SYNTHETIC_NOTICE|MISSKEY_TOKEN|MISSKEY_URL|NO_BROWSER|OPEN_ERRORS|OPEN_URL|PICK_FILTER|PICK_INITIAL|PICK_NEW_FOLDER|PICK_TITLE|SETTING_NAME|SETTING_VALUE|STARTING_MAX_MS|STARTING_TEXT|STARTING_TITLE|STARTING_WINDOW_PID|STOP_SCREENLESS|UPDATE_BACK|UPDATE_DOWNLOAD|UPDATE_TARGET|VERIFY_FILE)(?![A-Z0-9_])';
const RENAMED_TEXT = Object.freeze([
  [new RegExp(`^(\\s*(?:export\\s+)?)AKANE_(${PRODUCT_ENV})`, 'gmu'), '$1YAORI_$2'],
  [new RegExp(`"AKANE_(${PRODUCT_ENV})`, 'gu'), '"YAORI_$1'],
  [/akane-independent-character\//gu, 'yaori-independent-character/'],
  [/\/akane-(images|balancer|image-server|standby)\b/gu, '/yaori-$1'],
]);
const RENAMED_PACKAGES = Object.freeze({ 'akane-launcher': 'yaori-launcher', 'akane-llm-activity': 'yaori-llm-activity', 'akane-heavens-door': 'yaori-heavens-door', 'akane-d4c': 'yaori-d4c', 'akane-local-servers': 'yaori-local-servers', 'akane-chat-independent-character': 'yaori-independent-character' });
const RENAMED_OUTBOX = Object.freeze([[/"protocol": "akane-independent-character\/1"/gu, '"protocol": "yaori-independent-character/1"']]);
/** Every Character's runtime outbox (independent-character-phase3.ts: data/runtime-outbox/<ID>/state.json). */
function outboxFiles(root) {
  return characterProgramDirs(root).flatMap((dir) => {
    const outboxes = path.join(dir, 'data', 'runtime-outbox');
    return isDir(outboxes) ? readdirSync(outboxes).map((id) => path.join(outboxes, id, 'state.json')) : [];
  });
}
const RENAMED_LEDGER = Object.freeze([
  [/"akaneId":/gu, '"yaoriId":'],
  [/"(merged|merge|card|birthDateSource)": "akane"/gu, '"$1": "yaori"'],
  [/"code": "akaneRefused"/gu, '"code": "yaoriRefused"'],
]);
/** Every program folder of an installation: the Launcher, the servers (servers/local's setup/ too), IC-Source and the Characters. */
function programDirs(root) {
  const servers = Object.values(SERVER_DIRS).map((name) => serverDir(root, name));
  return [launcherDir(root), ...servers, path.join(serverDir(root, SERVER_DIRS.local), 'setup'), ...characterProgramDirs(root)].filter(isDir);
}
const filesEndingIn = (dir, ...ends) => (isDir(dir) ? readdirSync(dir).filter((name) => ends.some((end) => name.endsWith(end))).map((name) => path.join(dir, name)) : []);
/** A step that writes a file again with these replacements, when they change it. */
function renamedFileStep(file, replacements, what, text = isFile(file) ? storedText(file) : null) {
  if (text === null) return [];
  const next = replacements.reduce((current, [pattern, to]) => current.replace(pattern, to), text);
  return next === text ? [] : [{ text: `${what} in ${file}: Yaori's names (T140)`, write: [file, next] }];
}
function packageNameStep(dir) {
  const file = path.join(dir, 'package.json');
  if (!isFile(file)) return [];
  const text = storedText(file);
  const pkg = storedJsonOf(text, file, storedObject);
  const name = RENAMED_PACKAGES[pkg.name];
  return name ? renamedFileStep(file, [[new RegExp(`"name": "${pkg.name}"`, 'u'), `"name": "${name}"`]], `the program's name ${pkg.name} → ${name}`, text) : [];
}
export function yaoriNames(root) {
  const dirs = programDirs(root);
  const settingFiles = [...dirs.flatMap((dir) => [path.join(dir, '.env'), ...filesEndingIn(path.join(dir, 'config'), '.json', '.cmd')]), path.join(serverDir(root, SERVER_DIRS.local), 'launch.json')];
  return [
    ...settingFiles.flatMap((file) => renamedFileStep(file, RENAMED_TEXT, 'the names of the settings')),
    ...dirs.flatMap(packageNameStep),
    ...filesEndingIn(path.join(serverDir(root, SERVER_DIRS.d4c), 'data'), '.json').flatMap((file) => renamedFileStep(file, RENAMED_LEDGER, "D4C's record of a migration")),
    ...outboxFiles(root).flatMap((file) => renamedFileStep(file, RENAMED_OUTBOX, "the Character's runtime outbox")),
  ];
}

/** The steps of this release, in order. Each is (root, releaseRoot) => steps. */
export const MIGRATION_STEPS = Object.freeze([removeKreaImageModels, yaoriNames]);

/**
 * The migration an installation needs: { steps, warnings }. No step: nothing to migrate. Throws when the folder is not an
 * installed Yaori.
 */
export function planMigration(root, releaseRoot, { steps = MIGRATION_STEPS } = {}) {
  if (!isDir(launcherDir(root)) || !isDir(charactersDir(root))) throw new Error(`The selected folder does not look like an installed Yaori (launcher / independent-characters not found): ${root}`);
  return { steps: steps.flatMap((plan) => plan(root, releaseRoot)), warnings: [] };
}

const STEP_ACTIONS = Object.freeze({
  mkdir: (target) => mkdirSync(target, { recursive: true }),
  rename: ([from, to]) => { mkdirSync(path.dirname(to), { recursive: true }); renameSync(from, to); },
  replace: ([from, to]) => { rmSync(to, { recursive: true, force: true }); mkdirSync(path.dirname(to), { recursive: true }); cpSync(from, to, { recursive: true }); },
  copyFile: ([from, to]) => { mkdirSync(path.dirname(to), { recursive: true }); copyFileSync(from, to); },
  write: ([file, content]) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, content); },
  unlink: (file) => rmSync(file, { force: true }),
  rmdir: (dir) => rmSync(dir, { recursive: true, force: true }),
});
/**
 * Does the steps of a plan. `phase`: 'beforeStop' does only the steps marked `beforeStop` (what must change before the
 * installed Launcher can stop Yaori), 'afterStop' the others; without it, all.
 */
export function applyMigration(plan, { log = () => {}, phase } = {}) {
  for (const step of plan.steps) {
    if (phase === 'beforeStop' && !step.beforeStop) continue;
    if (phase === 'afterStop' && step.beforeStop) continue;
    log(`  - ${step.text}`);
    const kind = Object.keys(STEP_ACTIONS).find((name) => step[name] !== undefined);
    if (!kind) throw new Error(`Unknown migration step: ${step.text}`);
    STEP_ACTIONS[kind](step[kind]);
  }
}

/** The lines of a plan or a report (its steps as objects or, in the public plan, as their texts): what the migration does (or did) and the notes for afterwards. */
export function migrationLines(plan, { done = false } = {}) {
  if (!plan?.steps?.length) return [];
  const lines = [`Migration (${done ? 'done before the update' : 'done first, before the programs are updated'}): ${plan.steps.length} steps`];
  for (const step of plan.steps) lines.push(`  - ${typeof step === 'string' ? step : step.text}`);
  for (const warning of plan.warnings ?? []) lines.push(`  Note: ${warning}`);
  return lines;
}
