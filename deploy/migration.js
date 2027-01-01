// The migration of an installed Yaori, as a part of Deploy. A migration changes what the update's own merge keeps as the
// user left it (for example a value of an installed config/models.json that a release has to change once). It never goes into
// the product's own programs, only into deploy/, which the update uses from the release and never installs. The check of the
// update (plan) reports whether a migration is needed and what it would do; the update does it first, after the one
// confirmation, then updates the programs as always. Every step is planned only when its condition still holds, so a migration
// that stopped half way continues on the next run, and an installation that needs nothing gets no step and no note.
//
// T123 (0.8.23.70): each entry of MIGRATION_STEPS carries the version whose release changed the shape it brings an installation to.
// An installation runs, in the order of the versions, the entries newer than its installed version (the oldest version among its
// programs' package.json) and not newer than the release's version (the version of the release's independent-character-source, the
// one the update gives every Character). The update plans each entry on the files as the entries before it left them.
// Y52-01: every file the migration writes is written whole (a temporary file, synced, then renamed over it), and before its first
// write the file as it was (or that it was not there) is kept in the migration's backup inside the installation
// (.yaori-migration-backup-<id>/, with its journal written before each write). A migration that fails, or an update that fails after
// it, puts every file back; the update removes the backup when it is committed; a run cut off leaves it, and the next run puts it
// back (or, the update's journal saying committed, removes it).
// A new step: { version, plan: (root, releaseRoot, options) => steps } (options: planMigration's, given to every plan; a step that
// needs none leaves it), added to MIGRATION_STEPS, with its test in deploy/test.
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { closeSync, constants, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launcherDir, charactersDir, characterSourceDir, serverDir, SERVER_DIRS } from './install-layout.cjs';
import { guideLooks as guideLooksOf } from './guide-looks.js';
import { placeWrittenSync, storedJson, storedJsonOf, storedObject, storedObjectAt, storedOneOf, storedOrNull, storedShape, storedText } from './stored-file.cjs';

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
function characterProgramDirs(root) {
  const dirs = [characterSourceDir(root)];
  const characters = charactersDir(root);
  for (const name of isDir(characters) ? readdirSync(characters) : []) {
    const dir = path.join(characters, name);
    if (!name.startsWith('.') && isFile(path.join(dir, 'character-local.json'))) dirs.push(dir);
  }
  return dirs;
}
/** Those of them whose installed program (its package.json) is older than `before`. */
function olderCharacterDirs(root, before) {
  return characterProgramDirs(root).filter((dir) => {
    const pkg = readJsonSoft(path.join(dir, 'package.json'));
    return typeof pkg?.version === 'string' && versionBefore(pkg.version, before);
  });
}
/**
 * The steps that change config/models.json of IC-Source and every Character whose installed program (its package.json) is
 * older than `before`, once. `change(models, modelsFile)` edits the parsed file in place and returns the step's text, or null
 * when that file needs nothing.
 */
export function modelsFileSteps(root, before, change) {
  const steps = [];
  for (const dir of olderCharacterDirs(root, before)) {
    const modelsFile = path.join(dir, 'config', 'models.json');
    const models = readJsonSoft(modelsFile);
    if (models === null) continue;
    // T123 (R10): a models.json whose models is not a list is not skipped; it is an error naming the file
    if (!Array.isArray(models.models)) throw new Error(`The installed models file has no list of models: ${modelsFile}`);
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

/**
 * T220 (0.9.9.1.3, the audit's A991-01): the topic names (T47) of an Active Context kept before 0.9.9.1. From 0.9.9.1 each name a
 * Character gives one of its interests is a row of the table interest_topic_names in its memory database (data/memory/<ID>.sqlite),
 * written with its Active Context (active_context_latest). An Active Context kept before holds the names in its selections only;
 * the names that are not their interests' topics in the table yet (none of the table, or another name as the last row of that
 * interest) are added, one row each, at the time the Active Context was saved, whatever the Character's settings (also when its
 * number of interests is 0: the program no longer reads them at its start). Planned while a name is missing, so a migration that
 * stopped half way adds only the rest, and again adds nothing. A database whose kept Active Context or names cannot be read stops
 * the update (R10), as it would stop the Character.
 */
export const TOPIC_NAMES_IN = '0.9.9.1.3';
const ACTIVE_CONTEXT_TABLE = 'active_context_latest';
const TOPIC_TABLE_SQL = `CREATE TABLE IF NOT EXISTS interest_topic_names (
    seq INTEGER PRIMARY KEY, item_key TEXT NOT NULL, topic TEXT NOT NULL, named_at TEXT NOT NULL);`;
const TOPIC_NAME_CHARS = 60; // the Character's perception.ts topicName
const isTopicName = (value) => typeof value === 'string' && value === value.replace(/\s+/gu, ' ').trim() && value !== '' && Array.from(value).length <= TOPIC_NAME_CHARS;
let sqlite = null;
/** node:sqlite, loaded when a memory database is read (Node.js 22 calls it experimental; that notice says nothing about Deploy). */
function sqliteDatabase(file, options) {
  if (!sqlite) {
    const emit = process.emitWarning;
    process.emitWarning = (warning, ...rest) => { if (!/SQLite is an experimental feature/u.test(String(warning?.message ?? warning))) emit.call(process, warning, ...rest); };
    try { sqlite = createRequire(import.meta.url)('node:sqlite'); } finally { process.emitWarning = emit; }
  }
  return options ? new sqlite.DatabaseSync(file, options) : new sqlite.DatabaseSync(file);
}
const tableIn = (db, table) => Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table));
/** The kept Active Context of a memory database (its saved time and selections), or null when there is none. */
function keptActiveContext(db, file) {
  if (!tableIn(db, ACTIVE_CONTEXT_TABLE)) return null;
  const row = db.prepare(`SELECT payload FROM ${ACTIVE_CONTEXT_TABLE} WHERE singleton=1`).get();
  if (!row) return null;
  const where = `${ACTIVE_CONTEXT_TABLE}.payload of ${file}`;
  const state = storedJsonOf(row.payload, where, storedObject);
  const readable = Array.isArray(state.result?.selections) && typeof state.savedAt === 'string' && Number.isFinite(Date.parse(state.savedAt));
  if (!readable) throw new Error(`Stored data cannot be read (no saved time or selections): ${where}`);
  return { savedAt: state.savedAt, selections: state.result.selections };
}
/** The topic of each interest by its key (the name of its last row) in a memory database; none without the table. */
function keptTopics(db, file) {
  const topics = new Map();
  if (!tableIn(db, 'interest_topic_names')) return topics;
  for (const naming of db.prepare('SELECT seq,item_key,topic,named_at FROM interest_topic_names ORDER BY seq').all()) {
    // as the Character reads a row (active-context-persistence.ts keptTopicNaming): one it would stop at stops the update
    const readable = Number.isSafeInteger(naming.seq) && typeof naming.item_key === 'string' && naming.item_key && isTopicName(naming.topic)
      && typeof naming.named_at === 'string' && Number.isFinite(Date.parse(naming.named_at));
    if (!readable) throw new Error(`Stored data cannot be read (its number, key, topic name or time): interest_topic_names row ${String(naming.seq)} of ${file}`);
    topics.set(naming.item_key, naming.topic);
  }
  return topics;
}
/** The names an Active Context kept in this database gives that are not their interests' topics in the table yet: [key, topic, time] each. */
function missingTopicNames(file) {
  const db = sqliteDatabase(file, { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout=5000;');
    const kept = keptActiveContext(db, file);
    if (!kept) return [];
    const topics = keptTopics(db, file), missing = [];
    for (const item of kept.selections) {
      if (item === null || typeof item !== 'object') throw new Error(`Stored data cannot be read (a selection that is not an object): ${ACTIVE_CONTEXT_TABLE}.payload of ${file}`);
      if (item.topic === undefined) continue;
      if (typeof item.key !== 'string' || !item.key || !isTopicName(item.topic)) throw new Error(`Stored data cannot be read (a selection's key or topic name): ${ACTIVE_CONTEXT_TABLE}.payload of ${file}`);
      if (topics.get(item.key) === item.topic) continue;
      topics.set(item.key, item.topic);
      missing.push([item.key, item.topic, kept.savedAt]);
    }
    return missing;
  } finally { db.close(); }
}
/** Every installed Character's memory database (data/memory/<its ID>.sqlite, the ID of its character-local.json), where there is one. */
function memoryDatabases(root) {
  return characterProgramDirs(root).flatMap((dir) => {
    const localFile = path.join(dir, 'character-local.json');
    if (!isFile(localFile)) return []; // IC-Source: no Character
    const id = readJsonSoft(localFile)?.characterId;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]+$/u.test(id)) throw new Error(`The Character's ID cannot be read: ${localFile}`);
    const file = path.join(dir, 'data', 'memory', `${id}.sqlite`);
    return isFile(file) ? [file] : [];
  });
}
export function keptTopicNames(root) {
  return memoryDatabases(root).flatMap((file) => {
    const rows = missingTopicNames(file);
    return rows.length ? [{ text: `add the ${rows.length} topic name(s) of the kept Active Context to the table of topic names in ${file} (T47)`, sqlite: [file, rows] }] : [];
  });
}

/**
 * T256 (0.9.49): the product's screens are Akane Chat 8010, AI Model Activity 8011, Heaven's Door 8012 and D4C 8013 (they were
 * 8010, 8020, 8030 and 8044), and a new Character gets a port from 8021 to 8079. The update keeps an installed port, so a port
 * that is still the one shipped before is moved to the new one; a port the user set is kept. A new port that another program of
 * the product or a Character already has, or that another program uses (T264, T269: the GPT audit of 0.9.49.1 A491-01: the
 * update ran after the product stopped, so whatever answers there is not the product, and the screen moved there could not
 * start), is not taken: that program keeps its port. IC-Source's and every Character's
 * ports.llmActivity (where they send AI Model Activity their records) of 8020 follows AI Model Activity when it is on 8011.
 * A Character keeps its own port. Every config/settings.json is read through the stored-file entrance (one that cannot be read,
 * or whose ports are no object of whole numbers, stops the update: R10); one that is not there is nothing to change.
 */
export const PORTS_MOVED_IN = '0.9.49';
const MOVED_PORTS = Object.freeze([
  Object.freeze({ dir: SERVER_DIRS.llmActivity, key: 'llmActivity', from: 8020, to: 8011 }),
  Object.freeze({ dir: SERVER_DIRS.heavensDoor, key: 'heavensDoor', from: 8030, to: 8012 }),
  Object.freeze({ dir: SERVER_DIRS.d4c, key: 'd4c', from: 8044, to: 8013 }),
]);
const settingsWithPorts = storedShape({ ports: { '*': 'whole' } });
// T264, T269 (the GPT audits of 0.9.49.1 A491-01 and 0.9.51.1 A491-01-R1): a port is in use when a connection to it on 127.0.0.1
// is taken (as Heaven's Door looks at a Character's port: character-process.ts isLoopbackPortOpen, 800 ms), or when this PC does
// not let a server listen on it on every address (0.0.0.0: a screen serving the LAN listens there, loopback-host.ts listenHost) and
// on 127.0.0.1, alone (exclusive). A program on another address only (a LAN address, 127.0.0.2) is seen by the second. A look that
// fails or does not end in 5 s counts as in use: the port is not taken on a guess. A plan is not async, so a child Node.js looks.
const IN_USE = `const net=require('net');const port=Number(process.argv[1]);
const connects=()=>new Promise((done)=>{const s=net.connect({host:'127.0.0.1',port});s.setTimeout(800,()=>{s.destroy();done(false);});s.once('connect',()=>{s.destroy();done(true);});s.once('error',()=>done(false));});
const listens=(host)=>new Promise((done)=>{const s=net.createServer();s.once('error',()=>done(false));s.listen({port,host,exclusive:true},()=>s.close(()=>done(true)));});
(async()=>{const free=!(await connects())&&(await listens('0.0.0.0'))&&(await listens('127.0.0.1'));process.exit(free?3:4);})();`;
/** Whether `port` of this PC is in use (another program listens on it, on any address), or cannot be told. */
export function portInUse(port) {
  return spawnSync(process.execPath, ['-e', IN_USE, String(port)], { windowsHide: true, timeout: 5_000 }).status !== 3;
}
/** A program's config/settings.json ({ file, settings }), or null when it has none. */
function portSettings(dir) {
  const file = path.join(dir, 'config', 'settings.json');
  const settings = storedJson(file, settingsWithPorts);
  return settings === null ? null : { file, settings };
}
const portStep = (file, settings, text) => ({ text: `${text} in ${file} (T256)`, write: [file, `${JSON.stringify(settings, null, 2)}\n`] });
/** The values of an .env's text by name (the last line of a name wins; quotes around a value are taken off). Deploy's one reading of an .env (deploy.js, T256). */
export function readEnvValues(text) {
  const values = {};
  for (const line of text.split(/\r?\n/u)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/u.exec(line);
    if (!match || line.trimStart().startsWith('#')) continue;
    values[match[1]] = match[2].replace(/^(['"])(.*)\1$/u, '$2');
  }
  return values;
}
const characterLocalPort = storedShape({ port: 'whole' });
/**
 * A Character's own ports: the port of its character-local.json and YAORI_CHARACTER_PORT of its .env, as Heaven's Door reads them
 * (character-folder.ts folderPorts). R10: a character-local.json without a whole port, or a YAORI_CHARACTER_PORT that is no whole
 * number, stops the update naming the file; IC-Source has no character-local.json, and an .env without the line, or with it empty (.env.example's
 * "YAORI_CHARACTER_PORT=", copied when an API key is saved), gives no port.
 */
function characterOwnPorts(dir) {
  const localFile = path.join(dir, 'character-local.json');
  const local = storedJson(localFile, characterLocalPort);
  const envFile = path.join(dir, '.env');
  const env = storedText(envFile);
  const value = env === null ? undefined : readEnvValues(env).YAORI_CHARACTER_PORT || undefined;
  if (value !== undefined && !/^\d+$/u.test(value)) throw new Error(`Stored data cannot be read ("YAORI_CHARACTER_PORT" is not a whole number): ${envFile}`);
  return [...(local ? [local.port] : []), ...(value !== undefined ? [Number(value)] : [])];
}
/** `inUse(port)`: whether another program uses that port (portInUse; a test gives its own). */
export function productPorts(root, _releaseRoot, { portInUse: inUse = portInUse } = {}) {
  const chat = portSettings(serverDir(root, SERVER_DIRS.akaneChat));
  const moved = MOVED_PORTS.map((entry) => ({ ...entry, at: portSettings(serverDir(root, entry.dir)) }));
  const characters = characterProgramDirs(root);
  const characterPorts = new Set(characters.flatMap(characterOwnPorts));
  const productPort = (at, key) => at?.settings.ports[key];
  const steps = [];
  for (const entry of moved) {
    if (productPort(entry.at, entry.key) !== entry.from) continue;
    const others = [productPort(chat, 'akaneChat'), ...moved.filter((other) => other !== entry).map((other) => productPort(other.at, other.key))];
    if (characterPorts.has(entry.to) || others.includes(entry.to) || inUse(entry.to)) continue;
    entry.at.settings.ports[entry.key] = entry.to;
    steps.push(portStep(entry.at.file, entry.at.settings, `${entry.key}'s port ${entry.from} → ${entry.to}`));
  }
  const activity = moved.find((entry) => entry.key === 'llmActivity');
  if (productPort(activity.at, 'llmActivity') !== activity.to) return steps;
  for (const dir of characters) {
    const at = portSettings(dir);
    if (productPort(at, 'llmActivity') !== activity.from) continue;
    at.settings.ports.llmActivity = activity.to;
    steps.push(portStep(at.file, at.settings, `AI Model Activity's port ${activity.from} → ${activity.to}`));
  }
  return steps;
}

/**
 * 0.9.55.7 (the GPT audit of 0.9.55.6, A556-01; R11, R27): from this version a Character counts how it sees its relation with someone
 * per person (its partner-standings.ts viewSignatureOf): a view of a situation that tells the partner's standing is keyed by the kind
 * of the situation (what is going on, its role, the standing, each compared as below) and " | @" with whom the replies answered; one
 * that tells no standing keeps the kind alone. A view of a standing that an earlier version kept (keyed by the kind alone) gets its
 * key here, from the replies its nights counted into it (recall_situations of that kind judged up to gestalt_meta views_through):
 * all to one person (or all to nobody), that person's key; to more than one, or none found, the key of a view formed before views were
 * kept apart, " | *" with views_through (the Character mixes it into no reply and counts no reply into it; Heaven's Door shows the
 * replies judged up to then as its grounds). Only the key changes (the column signature and data_json's signature, one transaction
 * a database); its points, strength, name and description, and the expectations, mixes and situations, stay as they are. Planned
 * while such a view is there, so a second run plans nothing. A row that cannot be read (JSON of another shape, a column that is not
 * a text) stops the update naming the database and the row (R10), as it would stop the Character.
 * R13 (the review of 0.9.55.7): the rule of a key (how the kind of a situation is compared and written, a person's key, a set-apart
 * key) is only in the release's partner-standings.ts, the file the Character and Heaven's Door use; this reads the rows and runs that
 * file once a database in a child Node.js (as deploy.js checks a merged models.json by the release's own models-file.ts).
 */
export const GESTALT_PER_PERSON_IN = '0.9.55.7';
const keptView = storedShape({ signature: 'string', activity: 'string', role: 'string', partner: 'string' });
const judgedKind = storedShape({ 'activity?': 'string', 'role?': 'string', 'partner?': 'string' });
/** A column the Character keeps as a text (null too where `nullable`); anything else stops the update naming the database and the row (R10). */
function textColumn(value, where, nullable = false) {
  if (typeof value === 'string' || (nullable && value === null)) return value;
  throw new Error(`Stored data cannot be read (not a text): ${where}`);
}
/** gestalt_meta views_through of a database that keeps views ('' before its first night counted any; undefined: no gestalt_meta). */
function viewsThrough(db, file) {
  if (!tableIn(db, 'gestalt_meta')) return undefined;
  const row = db.prepare("SELECT value FROM gestalt_meta WHERE key='views_through'").get();
  return row ? textColumn(row.value, `gestalt_meta views_through of ${file}`) : '';
}
/** The views a database keeps: { id, signature, data } each. */
function keptViews(db, file) {
  return db.prepare('SELECT id, signature, data_json FROM gestalt_views ORDER BY id').all().map((row) => {
    const where = `gestalt_views.data_json of ${String(row.id)} in ${file}`;
    const signature = textColumn(row.signature, `gestalt_views.signature of ${String(row.id)} in ${file}`);
    return { id: row.id, signature, data: storedJsonOf(textColumn(row.data_json, where), where, keptView) };
  });
}
/** The situations judged up to `through`: { partnerId, activity, role, partner } each (partnerId null: the reply answered nobody). */
function judgedThrough(db, file, through) {
  if (!tableIn(db, 'recall_situations')) return [];
  return db.prepare('SELECT reply_id, partner_id, data_json FROM recall_situations WHERE judged_at <= ?').all(through).map((row) => {
    const where = `recall_situations ${String(row.reply_id)} of ${file}`;
    const { activity, role, partner } = storedJsonOf(textColumn(row.data_json, where), where, judgedKind);
    return { partnerId: textColumn(row.partner_id, `${where} (partner_id)`, true), activity, role, partner };
  });
}
/**
 * Run in a child Node.js with the release's partner-standings.ts (its URL the argument) and { views, judged, through } as JSON on
 * stdin: a view of a standing keyed by the kind alone gets the key of the one person its counted replies answered, or else the
 * set-apart key; writes [[id, signature], ...] (the other views are not in it).
 */
const VIEW_KEYS = `const { situationKey, signatureOf, viewSignatureOf, setApartSignatureOf } = await import(process.argv[1]);
let text = ''; for await (const chunk of process.stdin) text += chunk;
const { views, judged, through } = JSON.parse(text);
const partners = new Map();
for (const situation of judged) partners.set(signatureOf(situation), (partners.get(signatureOf(situation)) ?? new Set()).add(situation.partnerId));
const keyed = views.filter(({ signature, data }) => situationKey(data.partner) !== '' && signature === signatureOf(data));
process.stdout.write(JSON.stringify(keyed.map(({ id, data }) => {
  const counted = partners.get(signatureOf(data)); // undefined: no counted reply found
  return [id, counted?.size === 1 ? viewSignatureOf({ ...data, partnerId: [...counted][0] }) : setApartSignatureOf(data, through)];
})));`;
/** The new keys by the release's partner-standings.ts (VIEW_KEYS); a release without it, or a run that fails, stops the update. */
function releaseViewKeys(releaseRoot, file, input) {
  const rule = path.join(characterSourceDir(releaseRoot), 'src', 'partner-standings.ts');
  if (!existsSync(rule)) throw new Error(`The release has no ${rule} (the rule of a view's key); nothing was changed: ${file}`);
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', VIEW_KEYS, pathToFileURL(rule).href], { input: JSON.stringify(input), encoding: 'utf8', windowsHide: true, maxBuffer: Infinity });
  if (run.status !== 0) throw new Error(`The keys of the views could not be made by the release's partner-standings.ts (${(run.error?.message ?? run.stderr).trim().split('\n').pop()}); nothing was changed: ${file}`);
  return JSON.parse(run.stdout);
}
/** The new key of each view of a standing kept by the kind alone in a database: [id, signature, data_json] each. */
function personKeys(file, releaseRoot) {
  const db = sqliteDatabase(file, { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout=5000;');
    if (!tableIn(db, 'gestalt_views')) return [];
    const views = keptViews(db, file);
    if (!views.length) return [];
    const through = viewsThrough(db, file);
    const keys = releaseViewKeys(releaseRoot, file, { views, judged: judgedThrough(db, file, through ?? ''), through: through ?? '' });
    if (keys.length && through === undefined) throw new Error(`Stored data cannot be read (there is no gestalt_meta beside gestalt_views): ${file}`);
    const dataOf = new Map(views.map(({ id, data }) => [id, data]));
    return keys.map(([id, signature]) => [id, signature, JSON.stringify({ ...dataOf.get(id), signature })]);
  } finally { db.close(); }
}
export function gestaltPerPerson(root, releaseRoot) {
  return memoryDatabases(root).flatMap((file) => {
    const keys = personKeys(file, releaseRoot);
    return keys.length ? [{ text: `key the ${keys.length} view(s) of a partner's standing by the person they were formed with in ${file} (A556-01)`, gestaltKeys: [file, keys] }] : [];
  });
}

/**
 * 0.9.58.1 (the GPT audit of 0.9.56.2, A562-01; R11, R10): from this version Heaven's Door makes a fork's saved Active Context (the
 * row of its interests now, active_context_latest, and every set put away, interest_view_sets) its own when it makes the fork, and a
 * Character takes up only rows of its own (before, a fork took up those of the one it was forked from when it first loaded them, and
 * Heaven's Door copied them as they were). A fork made by an earlier version that never loaded its interests (it never started, or
 * its interests are off) still holds rows of the one it was forked from, or, forked again before, of a Character further up its line
 * (O → P → C, none of them ever loaded). Each installed fork (its card's lineage.forkedFrom) gets every such row as its own: whose
 * it is (its ID and its research snapshot's owner) and nothing else (its identityKey, activation, clocks, items, identities and view
 * stay), one transaction a database. Its line is the one it was forked from and, through the installed Characters' cards, the one
 * that one was forked from, and so on. A row that cannot be read, or of a Character not of its line, stops the update naming the
 * database and the row, and nothing is written. Planned while such a row is there, so a second run plans nothing.
 * R13: a card is read by the release's stored-card.ts and a row by the release's active-context-owner.ts (keptActiveContexts, the
 * entry of a kept row, and rowOwnedBy, the one rule of a row made someone's: the files the Character and Heaven's Door use), in a child
 * Node.js, as gestaltPerPerson runs the release's partner-standings.ts.
 */
export const FORK_OWNERS_IN = '0.9.58.1';
const VIEW_SETS_TABLE = 'interest_view_sets';
const KEY_COLUMNS = Object.freeze({ [ACTIVE_CONTEXT_TABLE]: 'singleton', [VIEW_SETS_TABLE]: 'view_id' });
/**
 * Run in a child Node.js with the release's stored-card.ts and active-context-owner.ts (their URLs the arguments) and the installed
 * Characters ([{ id, card, db }], db null without a memory database) as JSON on stdin: writes [[db, [[table, key, payload], ...]], ...]
 * for each fork with rows of its line (each payload the row as the fork's); an error is written as one line on stderr.
 */
const FORK_ROWS = `try {
const { storedCharacterCard } = await import(process.argv[1]);
const { keptActiveContexts, rowOwnedBy, ACTIVE_CONTEXT_TABLE, VIEW_SETS } = await import(process.argv[2]);
const { StoredDataError } = await import(new URL('./stored-file.ts', process.argv[2]).href);
const { DatabaseSync } = await import('node:sqlite');
let text = ''; for await (const chunk of process.stdin) text += chunk;
const characters = JSON.parse(text);
const cards = new Map(characters.map(({ id, card }) => [id, card])), parents = new Map();
/** The one an installed Character was forked from (its card's lineage), read once; null when it is no fork or not installed. */
const parentOf = (id) => {
  if (!cards.has(id)) return null;
  if (!parents.has(id)) { const from = storedCharacterCard(cards.get(id))?.yaoriConfig?.lineage?.forkedFrom; parents.set(id, typeof from === 'string' && from ? from : null); }
  return parents.get(id);
};
const out = [];
for (const { id, db: file } of characters) {
  if (!file) continue;
  const line = [];
  for (let at = parentOf(id); at && at !== id && !line.includes(at); at = parentOf(at)) line.push(at);
  if (!line.length) continue;
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout=5000;');
    const { latest, sets } = keptActiveContexts(db, file), rows = [];
    for (const [table, kept] of [[ACTIVE_CONTEXT_TABLE, latest], [VIEW_SETS, sets]]) for (const { key, row } of kept) {
      if (row.characterId === id) continue;
      if (!line.includes(row.characterId)) throw new StoredDataError(file + ' (' + table + ' ' + String(key) + ')', 'it is not ' + id + "'s nor of the line it was forked from (" + line.join(', ') + ") but " + row.characterId + "'s");
      rows.push([table, key, JSON.stringify(rowOwnedBy(row, id))]);
    }
    if (rows.length) out.push([file, rows]);
  } finally { db.close(); }
}
process.stdout.write(JSON.stringify(out));
} catch (error) { process.stderr.write('\\n' + String(error?.message ?? error).replace(/\\s+/gu, ' ')); process.exit(1); }`;
/** Every installed Character: { id, dir, card, db } (its folder; its card data/characters/<id>.png; db its memory database, or null). */
function installedCharacters(root) {
  return characterProgramDirs(root).flatMap((dir) => {
    const localFile = path.join(dir, 'character-local.json');
    if (!isFile(localFile)) return []; // IC-Source: no Character
    const id = readJsonSoft(localFile)?.characterId;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]+$/u.test(id)) throw new Error(`The Character's ID cannot be read: ${localFile}`);
    const db = path.join(dir, 'data', 'memory', `${id}.sqlite`);
    return [{ id, dir, card: path.join(dir, 'data', 'characters', `${id}.png`), db: isFile(db) ? db : null }];
  });
}
export function forkOwners(root, releaseRoot) {
  const characters = installedCharacters(root);
  if (!characters.some((character) => character.db)) return [];
  const src = path.join(characterSourceDir(releaseRoot), 'src');
  const rules = ['stored-card.ts', 'active-context-owner.ts'].map((name) => path.join(src, name));
  for (const rule of rules) if (!existsSync(rule)) throw new Error(`The release has no ${rule} (how a card and a saved Active Context are read); nothing was changed`);
  const run = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', FORK_ROWS, ...rules.map((rule) => pathToFileURL(rule).href)],
    { input: JSON.stringify(characters), encoding: 'utf8', windowsHide: true, maxBuffer: Infinity });
  if (run.status !== 0) throw new Error(`${(run.error?.message ?? run.stderr).trim().split('\n').pop()} (the saved interests of the forks were not made theirs; nothing was changed)`);
  return JSON.parse(run.stdout).map(([file, rows]) => ({ text: `make the ${rows.length} saved Active Context row(s) of the line it was forked from the fork's own in ${file} (A562-01)`, forkOwners: [file, rows] }));
}

/**
 * T278 (0.9.59.2): a Character asks Akane Chat to change the calendar with the operations of one change together (the payload of
 * schedule.change.request: operations, a list). A request still waiting in a Character's runtime outbox from before (operation:
 * one) is that list of one; Akane Chat refuses the old form, and the change would be lost.
 */
export const SCHEDULE_OPERATIONS_IN = '0.9.59.2';
/** The waiting event as this release sends it: a schedule.change.request with one operation made a list of one; any other as it is. */
function withScheduleOperations(event) {
  const payload = event?.envelope?.payload;
  if (event?.envelope?.type !== 'schedule.change.request' || !payload || typeof payload !== 'object' || !Object.hasOwn(payload, 'operation') || Object.hasOwn(payload, 'operations')) return event;
  const { operation, ...rest } = payload;
  return { ...event, envelope: { ...event.envelope, payload: { ...rest, operations: [operation] } } };
}
export function scheduleOperations(root) {
  return outboxFiles(root).filter(isFile).flatMap((file) => {
    const state = storedJson(file, storedObject);
    if (!Array.isArray(state.durable) || state.durable.some((event) => !event || typeof event !== 'object' || Array.isArray(event))) throw new Error(`${file}: durable is not a list of events (the Character's runtime outbox); nothing was changed`);
    const durable = state.durable.map(withScheduleOperations);
    const changed = durable.filter((event, i) => event !== state.durable[i]).length;
    return changed ? [{ text: `the ${changed} waiting calendar change request(s) of ${file}: their operation as a list of one (T278)`, write: [file, `${JSON.stringify({ ...state, durable }, null, 2)}\n`] }] : [];
  });
}

/**
 * T132 (0.9.60): a Claim of the Semantic Knowledge is known in the memories of the persona units that learnt it (the table
 * knowledge_claim_memories; a Claim with no row is the card's own, as every Claim before). A store made before has not the table,
 * and a Character opens its Semantic Knowledge (and its long-term memory with it) only when the store has every table of its
 * schema: the table is made, empty, in each Character's memory database that holds a Semantic Knowledge without it.
 */
export const CLAIM_MEMORIES_IN = '0.9.60';
const CLAIM_MEMORIES_SQL = `CREATE TABLE IF NOT EXISTS knowledge_claim_memories (
  claim_id TEXT NOT NULL,
  memory TEXT NOT NULL,
  PRIMARY KEY(claim_id, memory),
  FOREIGN KEY(claim_id) REFERENCES knowledge_claims(id) ON DELETE CASCADE
);`;
export function claimMemories(root) {
  return memoryDatabases(root).flatMap((file) => {
    const db = sqliteDatabase(file, { readOnly: true });
    try {
      const due = tableIn(db, 'semantic_meta') && tableIn(db, 'knowledge_claims') && !tableIn(db, 'knowledge_claim_memories');
      return due ? [{ text: `make the table of the memories a Claim is known in (knowledge_claim_memories, empty) in ${file} (T132)`, claimMemories: file }] : [];
    } finally { db.close(); }
  });
}

/**
 * The entries of this release, each { version, plan }: `version` is the release that changed the shape its step brings an
 * installation to; `plan(root, releaseRoot, options)` answers the steps while its condition holds (options: planMigration's, e.g. T264's portInUse). yaoriNames is of 0.8.23.69: its part for
 * the Characters' runtime outboxes came then, so an installation of 0.8.23.59 to 0.8.23.68.x still needs it.
 */
/**
 * T281 (Character Card V3's lorebook): from this version every entry of a chat's lorebook (Akane Chat's data/lorebooks/<chat>.json)
 * carries V3's secondary_keys, selective, use_regex and case_sensitive, and Akane Chat reads none without them (R10). An entry of a
 * file an earlier version wrote gets them as it matched until then: no second keywords, not selective, no regular expressions, case
 * not compared. Nothing else changes (its revision, its other fields, the order of the entries). Planned while such an entry is
 * there, so a second run plans nothing. A file that cannot be read, or whose entries are not a list of objects, stops the update
 * naming it (R10), as it would stop Akane Chat.
 */
export const LOREBOOK_V3_IN = '0.9.62';
const LOREBOOK_V3_FIELDS = Object.freeze({ secondary_keys: () => [], selective: () => false, use_regex: () => false, case_sensitive: () => false });
const keptLorebook = storedShape({ entries: [{}] }); // a list of objects (each entry's own fields: Akane Chat's chat-lorebook.ts)
export function lorebookV3Fields(root) {
  const dir = path.join(serverDir(root, SERVER_DIRS.akaneChat), 'data', 'lorebooks');
  const steps = [];
  for (const file of filesEndingIn(dir, '.json')) {
    const book = storedJson(file, keptLorebook);
    let added = 0;
    for (const entry of book.entries) {
      const missing = Object.keys(LOREBOOK_V3_FIELDS).filter((field) => !(field in entry));
      for (const field of missing) entry[field] = LOREBOOK_V3_FIELDS[field]();
      if (missing.length) added++;
    }
    if (added) steps.push({ text: `the Character Card V3 fields of ${added} lorebook entries in ${file} (T281)`, write: [file, `${JSON.stringify(book, null, 2)}\n`] });
  }
  return steps;
}

/**
 * T306 (the audit of 0.9.74, A74-06): from this version the kept diagnosis of this PC (servers/local/data/pc-diagnosis.json) holds
 * imageEvery, the GPUs "Use every GPU" draws on (image-server.js everyDevice), and the setup reads none without it (R10). The
 * diagnosis is what looking at this PC found, made again by [PC re-diagnosis] and after each setup; the image program's list it
 * needs is not at hand here, so a diagnosis kept before is taken away (kept in the backup), and the window makes it again when it
 * is next opened (made once by itself when none is kept). A diagnosis that cannot be read, or is no object, stops the update naming
 * it (R10), as it would stop the window.
 */
export const DIAGNOSIS_EVERY_GPU_IN = '0.9.77';
export function diagnosisEveryGpu(root) {
  const file = path.join(serverDir(root, SERVER_DIRS.local), 'data', 'pc-diagnosis.json');
  const kept = storedJson(file, storedObject);
  return kept === null || 'imageEvery' in kept ? [] : [{ text: `take away ${file}, kept before the GPUs of "Use every GPU" were in it; the window makes it again (T306)`, remove: file }];
}

/**
 * T312 (Mistral Small 4, shipped from this version, is the Aux model of Mistral Large 4): until this version the only Mistral model
 * shipped was Mistral Large 4, whose Aux model was itself, the one shipped model it could name. An installed models.json whose
 * mistral-large-4 still has that Aux model (mistral-large-4) gets mistral-small-4, the release's. An Aux model the user chose
 * (a Mistral model the user added) is kept as it is; so is a models.json without mistral-large-4. The update then adds the
 * release's mistral-small-4 entry, which the merged file's start check needs (deploy.js checkMergedModels).
 */
export const MISTRAL_SMALL_AUX_IN = '0.9.80';
export function mistralSmallAux(root) {
  return modelsFileSteps(root, MISTRAL_SMALL_AUX_IN, (models, file) => {
    const large = models.models.find((entry) => entry?.id === 'mistral-large-4');
    if (large?.auxModel !== 'mistral-large-4') return null;
    large.auxModel = 'mistral-small-4';
    return `Mistral Large 4's Aux model in ${file}: mistral-large-4 → mistral-small-4 (T312)`;
  });
}

/**
 * T168 (the Concierges and Butlers are Yaori's mascots, both named Yaori Ai): a Concierge's or Butler's card gets the release's
 * picture, name and description where they are still ones shipped before (a renamed one is told its old name), and a rewritten
 * Butler description the release's line on how he looks where that line is still shipped; what the user changed is kept (guide-looks.js).
 * A89-01: the step belongs to the version that ships the pictures at the size they were drawn (887px), so that an installation
 * of the version with the 256px ones gets them too (those are among the shipped pictures of past-guide-looks.json).
 */
export const GUIDE_LOOKS_IN = '0.9.89.1';
/** T168's step (guide-looks.js), given each installed Character's card by its folder name (the instance ID the records name). */
function guideLooks(root, releaseRoot) {
  return guideLooksOf(root, releaseRoot, new Map(installedCharacters(root).map(({ dir, card }) => [path.basename(dir), card])));
}

/**
 * T326 (nothing is taken from CivitAI): until this version the local servers window kept the user's CivitAI API key on this PC
 * (servers/local/image-server/.env), read by the image setup for the catalogue's models from there. Nothing reads it from this
 * version, and no screen is left that removes it, so a key kept before is taken away (kept in the backup). No file: nothing; one
 * that cannot be read stops the update naming it (R10).
 */
export const CIVITAI_KEY_GONE_IN = '0.9.91';
export function civitaiKeyGone(root) {
  const file = path.join(serverDir(root, SERVER_DIRS.local), 'image-server', '.env');
  return storedText(file) === null ? [] : [{ text: `take away ${file}, the CivitAI API key kept before; nothing uses it (T326)`, remove: file }];
}

/**
 * T330 (one time zone for every program: the zone of all chats, set with the globe of the chat window and kept by Akane Chat; the
 * device's while it is not told): until this version Heaven's Door, D4C, independent-character-source (what a new Character is made
 * from) and every Character kept a time zone of their own in config/settings.json (ui.timeZone), which no screen changed. From
 * this version their settings have no such item and a program refuses settings that still have it, so it is taken out of each
 * installed file; every other item stays, and so do the file's indentation, line ends and last line end. A file without the item
 * (or without the file): nothing; one that cannot be read, is not an object, or whose "ui" is not one, stops the update naming it (R10).
 */
export const OWN_TIME_ZONE_GONE_IN = '0.9.95';
/** The settings (an object) and their "ui" (an object, or undefined when there is none); for the stored-file entrance. */
function settingsWithUi(value) {
  const settings = storedObject(value);
  return { settings, ui: storedObjectAt(settings, 'ui') };
}
/** A settings file's text without its ui.timeZone, written as the file is (indentation, line ends); null when it has none. */
function withoutOwnTimeZone(text, file) {
  const { settings, ui } = storedJsonOf(text, file, settingsWithUi);
  if (!ui || !Object.hasOwn(ui, 'timeZone')) return null;
  delete ui.timeZone;
  const indent = /^\{\r?\n([ \t]+)\S/u.exec(text)?.[1] ?? '';
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  return JSON.stringify(settings, null, indent).replace(/\n/gu, eol) + (/\n$/u.test(text) ? eol : '');
}
export function ownTimeZoneGone(root) {
  const programs = [serverDir(root, SERVER_DIRS.heavensDoor), serverDir(root, SERVER_DIRS.d4c), ...characterProgramDirs(root)];
  return programs.flatMap((dir) => {
    const file = path.join(dir, 'config', 'settings.json');
    const text = storedText(file);
    const without = text === null ? null : withoutOwnTimeZone(text, file);
    return without === null ? [] : [{ text: `take the program's own time zone (ui.timeZone) out of ${file}; the zone of all chats is used (T330)`, write: [file, without] }];
  });
}

/**
 * T330 (the time zone of all chats is used by every program; no clock of one country is built in): until this version AI Model
 * Activity wrote a call's date and time in its call log (servers/llm-activity/data/log/llm-calls/<Character ID>-<YYYY-MM>.csv) on a
 * wall clock nine hours ahead of UTC, whatever the user's time zone, and read it back as that. From this version the column
 * dateTime is written in the time zone in use, and a last column, utcDateTime, keeps the row's instant in UTC
 * ("YYYY-MM-DDTHH:MM:SSZ"): that is what AI Model Activity reads back. Each installed log gets the column: its header row the
 * name, every row the instant its date and time meant. No row is taken out and nothing else of a row changes (R27): a row that
 * does not begin with a date and time (one cut short, which AI Model Activity left unread before) gets an empty cell and stays
 * unread; the line ends stay as they are. A log that has the column, an empty one, or no log: nothing. A log that cannot be read,
 * or whose first row is not the header the version before wrote, stops the update naming it (R10).
 */
export const CALL_LOG_INSTANT_IN = OWN_TIME_ZONE_GONE_IN;
const CALL_LOG_FILE = /^[A-Za-z0-9_-]{1,80}-\d{4}-\d{2}\.csv$/u;
const CALL_LOG_HEADER_BEFORE = 'dateTime,characterId,model,purpose,inputTokens,outputTokens';
const CALL_LOG_INSTANT_COLUMN = 'utcDateTime';
/** The hours ahead of UTC of the wall clock the version before wrote a call's date and time on. */
const CALL_LOG_HOURS_AHEAD_BEFORE = 9;
const CALL_LOG_MARK = '\uFEFF';
/** A row of the version before with its instant as a last cell (empty when the row does not begin with a date and time). */
function callLogRowWithInstant(line) {
  const found = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}),/u.exec(line);
  const wall = found ? Date.parse(`${found[1]}T${found[2]}Z`) : Number.NaN;
  return `${line},${Number.isFinite(wall) ? `${new Date(wall - CALL_LOG_HOURS_AHEAD_BEFORE * 3_600_000).toISOString().slice(0, 19)}Z` : ''}`;
}
/** A call log's text with the column of the instants; null when it has it already or is empty. */
function callLogWithInstants(text, file) {
  const parts = text.split(/(\r?\n)/u); // the rows at the even places, their line ends between them
  // the column is there, with or without the columns after it (T342: an update cut off after its migration, begun again)
  if (!text || `${parts[0]},`.startsWith(`${CALL_LOG_HEADER_BEFORE},${CALL_LOG_INSTANT_COLUMN},`)) return null;
  if (parts[0] !== CALL_LOG_HEADER_BEFORE) throw new Error(`${file} is not a call log of AI Model Activity: its first row is not "${CALL_LOG_HEADER_BEFORE}"`);
  const row = (part, index) => (index === 0 ? `${part},${CALL_LOG_INSTANT_COLUMN}` : callLogRowWithInstant(part));
  return CALL_LOG_MARK + parts.map((part, index) => (index % 2 || !part ? part : row(part, index))).join('');
}
export function callLogInstants(root) {
  const dir = path.join(serverDir(root, SERVER_DIRS.llmActivity), 'data', 'log', 'llm-calls');
  return filesEndingIn(dir, '.csv').filter((file) => CALL_LOG_FILE.test(path.basename(file))).flatMap((file) => {
    const text = storedText(file);
    const next = text === null ? null : callLogWithInstants(text, file);
    return next === null ? [] : [{ text: `give the rows of ${file}, AI Model Activity's call log, their instants (a column ${CALL_LOG_INSTANT_COLUMN}); every row stays (T330)`, write: [file, next] }];
  });
}

/**
 * T342 (a call's record keeps, of its input tokens, those the AI service read back from what it had kept and those it kept for
 * later calls; AI Model Activity counts the cost of each at its own price): until this version neither record had them. Each
 * installed record gets the two places, empty: AI Model Activity's call logs (servers/llm-activity/data/log/llm-calls/<Character
 * ID>-<YYYY-MM>.csv) the columns reusedInputTokens and cacheWriteTokens, and the Characters' own ledgers of their calls
 * (data/llm-calls/<YYYY-MM>.jsonl) the same two names as null. What a record says of a call is not changed (the counts written
 * before this version stay as they were written), no row or line is taken out (R27), and the line ends stay. A ledger line cut
 * short (by a power cut; the Character passes it over) stays as it is. A record that has the two already, an empty one, or none:
 * nothing. A call log that cannot be read, or whose first row is not the header the version before wrote, and a ledger line that
 * is not a JSON object stop the update naming them (R10).
 */
export const INPUT_PARTS_IN = '0.9.98';
const CALL_LOG_HEADER_WITH_INSTANT = `${CALL_LOG_HEADER_BEFORE},${CALL_LOG_INSTANT_COLUMN}`;
const INPUT_PART_NAMES = Object.freeze(['reusedInputTokens', 'cacheWriteTokens']);
const LEDGER_FILE = /^\d{4}-\d{2}\.jsonl$/u;
/** `text` with `change` done to each of its lines (the rows at the even places of the split, their line ends between them). */
function withEachLine(text, change) {
  return text.split(/(\r?\n)/u).map((part, index) => (index % 2 || !part ? part : change(part, index / 2))).join('');
}
/**
 * A call log's text (as read: without its mark) with the columns of the parts of the input, as written; null when it has them
 * already or is empty. A log of before T330's entry (an update over both versions is planned whole before any entry is done) is
 * taken as that entry leaves it.
 */
function callLogWithInputParts(text, file) {
  const header = text.split(/\r?\n/u, 1)[0];
  if (!text || header === `${CALL_LOG_HEADER_WITH_INSTANT},${INPUT_PART_NAMES.join(',')}`) return null;
  const rows = header === CALL_LOG_HEADER_BEFORE ? callLogWithInstants(text, file).slice(CALL_LOG_MARK.length) : text;
  if (header !== CALL_LOG_HEADER_BEFORE && header !== CALL_LOG_HEADER_WITH_INSTANT) throw new Error(`${file} is not a call log of AI Model Activity: its first row is not "${CALL_LOG_HEADER_WITH_INSTANT}"`);
  return CALL_LOG_MARK + withEachLine(rows, (line, row) => (row === 0 ? `${line},${INPUT_PART_NAMES.join(',')}` : `${line},,`));
}
/** Whether a ledger line is what a power cut or a forced end leaves (the Character's durable-file.ts isTornJsonlLine): the Character passes it over. */
const cutShort = (line) => line.includes('\u0000') || !line.trimEnd().endsWith('}');
/** A ledger line (`source`: its place) with the two names as null before its last part; the line itself when it has them or was cut short. */
function ledgerLineWithInputParts(line, source) {
  if (cutShort(line)) return line;
  const call = storedJsonOf(line, source, storedObject);
  if (INPUT_PART_NAMES.every((name) => name in call)) return line;
  const { fallbackIndex, ...rest } = call;
  for (const name of INPUT_PART_NAMES) if (!(name in rest)) rest[name] = null;
  return JSON.stringify('fallbackIndex' in call ? { ...rest, fallbackIndex } : rest);
}
function inputParts(root) {
  const logs = path.join(serverDir(root, SERVER_DIRS.llmActivity), 'data', 'log', 'llm-calls');
  const logSteps = filesEndingIn(logs, '.csv').filter((file) => CALL_LOG_FILE.test(path.basename(file))).flatMap((file) => {
    const text = storedText(file);
    const next = text === null ? null : callLogWithInputParts(text, file);
    return next === null ? [] : [{ text: `give the rows of ${file}, AI Model Activity's call log, the columns ${INPUT_PART_NAMES.join(' and ')} (empty); every row stays (T342)`, write: [file, next] }];
  });
  const ledgerSteps = characterProgramDirs(root).flatMap((dir) => filesEndingIn(path.join(dir, 'data', 'llm-calls'), '.jsonl')).filter((file) => LEDGER_FILE.test(path.basename(file))).flatMap((file) => {
    const text = storedText(file);
    const next = text === null ? null : withEachLine(text, (line, row) => ledgerLineWithInputParts(line, `${file} (line ${row + 1})`));
    return next === null || next === text ? [] : [{ text: `give the lines of ${file}, a Character's ledger of its calls, ${INPUT_PART_NAMES.join(' and ')} (null); every line stays (T342)`, write: [file, next] }];
  });
  return [...logSteps, ...ledgerSteps];
}

/**
 * T333 (a router's model whose URL is gone): until this version a save of a router's AI model in its [Detailed settings] took the
 * entry's `baseUrl` (the router's URL, which that screen does not show) away, and a custom AI model made there from one never had
 * it. Such a model cannot be called: the Character speaks with the default AI model instead. Each router's AI model of an installed
 * models.json without a URL gets its router's again: that of another entry of the same key name (`apiKeyEnv`: the routers are told
 * apart by it, the same in the whole installation), in the same file first, then in IC-Source's, then in another Character's. Where
 * no file has it (the router's only model was the one saved), the router's own saved key says it when its shape is of one service
 * alone (Groq, OpenRouter ...: the release's key-company.js). Else the entry stays as it is (the router's window in Settings sets
 * it).
 * A1043-01: until this version a change of a router's URL did not reach the custom AI models made from its models: they were asked at
 * the former address, with the router's new key. An entry with another URL than IC-Source's file says of its router (its first entry
 * of that key, as the router's window shows it) gets that one, where the program uses the same key as IC-Source: with a key of its
 * own (in its .env, by the same name or by its own, <ID>_<name>), a Character's router may be another one, and its URL stays. The request a Character takes at its next start
 * (character-pending-custom-models.json) is put right the same way, so that it does not bring the former URL, or none, back.
 */
export const ROUTER_URLS_BACK_IN = '0.9.104.4';
const PENDING_CUSTOM_MODELS = 'character-pending-custom-models.json';
const routerPart = { add: [{ id: 'string', provider: storedOneOf('router') }], remove: ['string'] };
/** The request as the Character takes it (custom-models.ts parsePendingCustomModels); another shape is an error naming the file (R10). */
const pendingCustomModels = storedShape({ schemaVersion: storedOneOf(1), add: [{ id: 'string', custom: storedOneOf(true) }], remove: ['string'], 'embedding?': routerPart, 'image?': routerPart });
const FIRST_ROUTER_KEY = 'ROUTER_API_KEY'; // the key of an entry that names none (router-slots.ts routerKeyOfModel)
const routerKeyOf = (entry) => entry.apiKeyEnv || FIRST_ROUTER_KEY;
const hasUrl = (entry) => typeof entry.baseUrl === 'string' && entry.baseUrl.trim() !== '';
/** The routers' entries of some lists of entries (one that is no list has none). */
const routerEntriesOf = (...lists) => lists.flatMap((list) => (Array.isArray(list) ? list : [])).filter((entry) => entry?.provider === 'router');
/** Those of a models.json: its AI models, then its Embedding models and image models. */
const routerEntriesOfFile = (models) => routerEntriesOf(models.models, models.embeddingModels, models.imageModels);
/** The URL of each router a models.json names, by the name of its key. */
function routerUrls(models) {
  const urls = new Map();
  for (const entry of routerEntriesOfFile(models)) if (hasUrl(entry) && !urls.has(routerKeyOf(entry))) urls.set(routerKeyOf(entry), entry.baseUrl);
  return urls;
}
/** The same of the models.json of a program's folder (none there: no router). */
function routerUrlsIn(dir) {
  const models = readJsonSoft(path.join(dir, 'config', 'models.json'));
  return models === null ? new Map() : routerUrls(models);
}
/** The saved API keys of a program, by name. */
const savedKeys = (dir) => readEnvValues(storedText(path.join(dir, '.env')) ?? '');
/** The key a program uses of those (api-keys.ts characterApiKeyCandidates): a Character's own, <ID>_<name>, before the one of the name; '' when it has none. */
const keyUsed = (keys, name) => Object.entries(keys).find(([own, value]) => value && own.endsWith(`_${name}`))?.[1] ?? (keys[name] || '');
/** Run in a child Node.js with the release's key-company.js (its URL the argument) and { name: key } as JSON on stdin: writes the address of the service used as a router whose keys alone have such a shape, by name. */
const KEY_URLS = `const { COMPANIES, judgeKey } = await import(process.argv[1]);
let text = ''; for await (const chunk of process.stdin) text += chunk;
const service = (key) => COMPANIES[judgeKey(key).slot];
process.stdout.write(JSON.stringify(Object.entries(JSON.parse(text)).flatMap(([name, key]) => service(key)?.models ? [[name, service(key).base]] : [])));`;
/** The URL of each router whose saved key says it, by the name of the key: the first .env that has the key, IC-Source's first. */
function urlsOfKeys(root, releaseRoot) {
  const values = characterProgramDirs(root).map(savedKeys);
  const keys = {};
  for (const [name, value] of values.flatMap(Object.entries)) if (/^ROUTER_(?:\d+_)?API_KEY$/u.test(name) && value) keys[name] ??= value;
  if (!Object.keys(keys).length) return new Map();
  const rule = path.join(serverDir(releaseRoot, SERVER_DIRS.akaneChat), 'public', 'key-company.js');
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', KEY_URLS, pathToFileURL(rule).href], { input: JSON.stringify(keys), encoding: 'utf8', windowsHide: true });
  if (run.status !== 0) throw new Error(`The routers of the saved API keys could not be told by the release's ${rule}; nothing was changed`);
  return new Map(JSON.parse(run.stdout));
}
function routerUrlsBack(root, releaseRoot) {
  let installed = null, ofKeys = null; // the other files, and then the keys, are read only when an entry lacks its URL
  const keyUrls = () => ofKeys ??= urlsOfKeys(root, releaseRoot);
  const everyFile = () => installed ??= characterProgramDirs(root).map(routerUrlsIn);
  const source = characterSourceDir(root), sourceUrls = routerUrlsIn(source), sourceKeys = savedKeys(source);
  /** The URL an entry of a program should have (`own`: the URLs of its models.json, `keys`: its saved keys); undefined: not known, or as it is. */
  const urlFor = (entry, own, keys) => {
    const key = routerKeyOf(entry);
    if (sourceUrls.has(key) && keyUsed(keys, key) === keyUsed(sourceKeys, key)) return sourceUrls.get(key);
    return hasUrl(entry) ? undefined : [own, ...everyFile()].find((urls) => urls.has(key))?.get(key) ?? keyUrls().get(key);
  };
  /** Puts the URLs of `entries` right; the step's text, or null when every one was as it should be. */
  const putRight = (entries, file, own, keys) => {
    const given = [];
    for (const entry of entries) {
      const url = urlFor(entry, own, keys);
      if (url === undefined || entry.baseUrl === url) continue;
      entry.baseUrl = url;
      given.push(entry.id);
    }
    return given.length ? `give ${given.join(', ')} in ${file} the URL of its router again (T333)` : null;
  };
  const ofFiles = modelsFileSteps(root, ROUTER_URLS_BACK_IN, (models, file) => putRight(routerEntriesOfFile(models), file, routerUrls(models), savedKeys(path.dirname(path.dirname(file)))));
  const ofRequests = olderCharacterDirs(root, ROUTER_URLS_BACK_IN).flatMap((dir) => {
    const file = path.join(dir, PENDING_CUSTOM_MODELS), request = storedJson(file, pendingCustomModels);
    if (request === null) return [];
    const text = putRight(routerEntriesOf(request.add, request.embedding?.add, request.image?.add), file, routerUrlsIn(dir), savedKeys(dir));
    return text ? [{ text, write: [file, `${JSON.stringify(request, null, 2)}\n`] }] : [];
  });
  return [...ofFiles, ...ofRequests];
}

export const MIGRATION_STEPS = Object.freeze([
  Object.freeze({ version: KREA_REMOVED_IN, plan: removeKreaImageModels }),
  Object.freeze({ version: '0.8.23.69', plan: yaoriNames }),
  Object.freeze({ version: TOPIC_NAMES_IN, plan: keptTopicNames }),
  Object.freeze({ version: PORTS_MOVED_IN, plan: productPorts }),
  Object.freeze({ version: GESTALT_PER_PERSON_IN, plan: gestaltPerPerson }),
  Object.freeze({ version: FORK_OWNERS_IN, plan: forkOwners }),
  Object.freeze({ version: SCHEDULE_OPERATIONS_IN, plan: scheduleOperations }),
  Object.freeze({ version: CLAIM_MEMORIES_IN, plan: claimMemories }),
  Object.freeze({ version: LOREBOOK_V3_IN, plan: lorebookV3Fields }),
  Object.freeze({ version: DIAGNOSIS_EVERY_GPU_IN, plan: diagnosisEveryGpu }),
  Object.freeze({ version: MISTRAL_SMALL_AUX_IN, plan: mistralSmallAux }),
  Object.freeze({ version: GUIDE_LOOKS_IN, plan: guideLooks }),
  Object.freeze({ version: CIVITAI_KEY_GONE_IN, plan: civitaiKeyGone }),
  Object.freeze({ version: OWN_TIME_ZONE_GONE_IN, plan: ownTimeZoneGone }),
  Object.freeze({ version: CALL_LOG_INSTANT_IN, plan: callLogInstants }),
  Object.freeze({ version: INPUT_PARTS_IN, plan: inputParts }),
  Object.freeze({ version: ROUTER_URLS_BACK_IN, plan: routerUrlsBack }),
]);

const programVersionOf = storedShape({ version: 'string' });
/** The version a program's package.json gives (an error naming it when it cannot be read or has none). */
const programVersion = (file) => storedJson(file, programVersionOf).version;
/** The installation's version: the oldest among its programs' package.json. */
function installedVersion(root) {
  const versions = programDirs(root).map((dir) => path.join(dir, 'package.json')).filter(isFile).map(programVersion);
  if (!versions.length) throw new Error(`No installed program of Yaori has a package.json: ${root}`);
  return versions.reduce((oldest, version) => (versionBefore(version, oldest) ? version : oldest));
}
/** The release's version: the release's independent-character-source (what the update gives every Character). */
function releaseVersion(releaseRoot) {
  const file = path.join(characterSourceDir(releaseRoot), 'package.json');
  if (!isFile(file)) throw new Error(`The release has no package.json of independent-character-source: ${file}`);
  return programVersion(file);
}
/** The entries this installation needs, in the order of their versions: newer than the installation, not newer than the release. */
export function dueMigrationSteps(root, releaseRoot, { steps = MIGRATION_STEPS } = {}) {
  if (!isDir(launcherDir(root)) || !isDir(charactersDir(root))) throw new Error(`The selected folder does not look like an installed Yaori (launcher / independent-characters not found): ${root}`);
  const from = installedVersion(root), to = releaseVersion(releaseRoot);
  return steps.filter((entry) => versionBefore(from, entry.version) && !versionBefore(to, entry.version))
    .sort((a, b) => (versionBefore(a.version, b.version) ? -1 : Number(versionBefore(b.version, a.version))));
}

/**
 * The migration an installation needs: { steps, warnings }. No step: nothing to migrate. Throws when the folder is not an
 * installed Yaori. Every entry is planned on the files as they are now (the check's report).
 */
export function planMigration(root, releaseRoot, options = {}) {
  return { steps: dueMigrationSteps(root, releaseRoot, options).flatMap(({ plan }) => plan(root, releaseRoot, options)), warnings: [] };
}

/** A file written whole: `fill` writes a temporary file beside it, which is synced and renamed over it (never half a file). */
function replaceWhole(file, fill) {
  mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    fill(temp);
    const fd = openSync(temp, 'r+');
    try { fsyncSync(fd); } finally { closeSync(fd); }
    placeWrittenSync(temp, file);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}
/** Writes a file whole (Deploy's journals and data writes too). */
export function writeFileWhole(file, content) { replaceWhole(file, (temp) => writeFileSync(temp, content, { flag: 'wx' })); }
const copyFileWhole = (from, to) => replaceWhole(to, (temp) => copyFileSync(from, temp, constants.COPYFILE_EXCL));

const BACKUP_PREFIX = '.yaori-migration-backup-';
const BACKUP_NAME = /^\.yaori-migration-backup-[0-9a-f]{16}$/u;
const BACKUP_JOURNAL = 'journal.json';
/** The folder of a migration's backup in an installation (`id`: the update's, 16 hex digits). */
export const migrationBackupDir = (root, id) => path.join(root, `${BACKUP_PREFIX}${id}`);
/** A migration's backup, not yet on disk: its folder and journal are written before the first write. */
export function openMigrationBackup(root, id) {
  return { root, dir: migrationBackupDir(root, id), journal: { schemaVersion: 1, root, files: [] } };
}
/** Before a file's first write: the file as it is (or that it is not there) goes into the backup, then the journal says so. */
function keepOriginal(backup, file) {
  if (backup.journal.files.some((entry) => entry.file === file)) return;
  const saved = isFile(file) ? String(backup.journal.files.length) : null;
  if (saved !== null) copyFileWhole(file, path.join(backup.dir, saved));
  backup.journal.files.push({ file, saved });
  writeFileWhole(path.join(backup.dir, BACKUP_JOURNAL), `${JSON.stringify(backup.journal, null, 2)}\n`);
}

const backupJournalOf = storedShape({ schemaVersion: storedOneOf(1), root: 'string', files: [{ file: 'string', saved: storedOrNull('string') }] });
const insideOf = (dir, file) => { const rel = path.relative(dir, file); return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel); };
/** The files a backup's journal names: each inside the installation (not in the backup) and its kept copy in the backup. */
function backupFiles(root, dir, journalFile) {
  const journal = storedJson(journalFile, backupJournalOf);
  if (journal === null) return []; // the journal comes before the first write: nothing was written
  const safe = (entry) => insideOf(root, entry.file) && !insideOf(dir, entry.file)
    && (entry.saved === null || (/^\d+$/u.test(entry.saved) && isFile(path.join(dir, entry.saved))));
  if (journal.root !== root || !journal.files.every(safe)) throw new Error(`Unrecognized migration backup: ${journalFile}`);
  return journal.files;
}
/** Puts back every file a migration wrote (as its backup kept it; one that was not there is removed), then removes the backup. Again gives the same. */
export function restoreMigrationBackup(root, dir) {
  if (!BACKUP_NAME.test(path.basename(dir)) || path.dirname(dir) !== root) throw new Error(`Unsafe migration backup: ${dir}`);
  if (!isDir(dir)) return;
  for (const entry of [...backupFiles(root, dir, path.join(dir, BACKUP_JOURNAL))].reverse()) {
    if (entry.saved === null) { if (exists(entry.file)) rmSync(entry.file); } // not there before (nor, a write that failed, now)
    else copyFileWhole(path.join(dir, entry.saved), entry.file);
  }
  rmSync(dir, { recursive: true, force: true });
}
/** The update is committed: its migration stays, its backup goes. */
export function removeMigrationBackup(backup) { rmSync(backup.dir, { recursive: true, force: true }); }
/** A run cut off left its migration's backup: it is put back, or only removed when it is `committedDir` (the update's journal says committed). */
export function recoverMigrationBackups(root, committedDir = null) {
  for (const name of readdirSync(root).filter((entry) => BACKUP_NAME.test(entry))) {
    const dir = path.join(root, name);
    if (dir === committedDir) rmSync(dir, { recursive: true, force: true });
    else restoreMigrationBackup(root, dir);
  }
}

// What a step may do: write a file (the others of the frame of 0.8.19.211 were never used and are gone), take one away (T306), or (T220, 0.9.9.1.3) add
// topic names to a Character's memory database, in one transaction, with the table made when it is not there. With a backup, each
// file as it was is kept first (a database with the files SQLite keeps beside it: put back together, or removed when not there).
const STEP_ACTIONS = Object.freeze({
  write: ([file, content], backup) => { if (backup) keepOriginal(backup, file); writeFileWhole(file, content); },
  // T306: a file taken away (diagnosisEveryGpu, civitaiKeyGone), kept first as above, so a restore puts it back
  remove: (file, backup) => { if (backup) keepOriginal(backup, file); rmSync(file, { force: true }); },
  // 0.9.55.7 (A556-01): the keys of a Character's views (gestaltPerPerson), in one transaction, each database kept first as above
  gestaltKeys: ([file, keys], backup) => {
    if (backup) for (const kept of [file, `${file}-wal`, `${file}-shm`]) keepOriginal(backup, kept);
    const db = sqliteDatabase(file);
    try {
      db.exec('PRAGMA busy_timeout=5000;');
      db.exec('BEGIN IMMEDIATE');
      try {
        const key = db.prepare('UPDATE gestalt_views SET signature=?, data_json=? WHERE id=?');
        for (const [id, signature, data] of keys) key.run(signature, data, id);
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    } finally { db.close(); }
  },
  // 0.9.58.1 (A562-01): the saved Active Context rows of a fork's line as its own (forkOwners), in one transaction, kept first as above
  forkOwners: ([file, rows], backup) => {
    if (backup) for (const kept of [file, `${file}-wal`, `${file}-shm`]) keepOriginal(backup, kept);
    const db = sqliteDatabase(file);
    try {
      db.exec('PRAGMA busy_timeout=5000;');
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const [table, key, payload] of rows) {
          const column = KEY_COLUMNS[table];
          if (!column) throw new Error(`Unknown table of a saved Active Context: ${table} (${file})`);
          db.prepare(`UPDATE ${table} SET payload=? WHERE ${column}=?`).run(payload, key);
        }
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    } finally { db.close(); }
  },
  // 0.9.60 (T132): the table of the memories a Claim is known in (claimMemories), kept first as above
  claimMemories: (file, backup) => {
    if (backup) for (const kept of [file, `${file}-wal`, `${file}-shm`]) keepOriginal(backup, kept);
    const db = sqliteDatabase(file);
    try { db.exec(`PRAGMA busy_timeout=5000; ${CLAIM_MEMORIES_SQL}`); } finally { db.close(); }
  },
  sqlite: ([file, rows], backup) => {
    if (backup) for (const kept of [file, `${file}-wal`, `${file}-shm`]) keepOriginal(backup, kept);
    const db = sqliteDatabase(file);
    try {
      db.exec(`PRAGMA busy_timeout=5000; ${TOPIC_TABLE_SQL}`);
      db.exec('BEGIN IMMEDIATE');
      try {
        const add = db.prepare('INSERT INTO interest_topic_names(item_key,topic,named_at) VALUES(?,?,?)');
        for (const row of rows) add.run(...row);
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    } finally { db.close(); }
  },
});
const inPhase = (phase) => (step) => (phase === 'beforeStop' ? Boolean(step.beforeStop) : phase !== 'afterStop' || !step.beforeStop);
/**
 * Does the steps of a plan. `phase`: 'beforeStop' does only the steps marked `beforeStop` (what must change before the
 * installed Launcher can stop Yaori), 'afterStop' the others; without it, all. `backup` (openMigrationBackup): keeps what they change.
 */
export function applyMigration(plan, { log = () => {}, phase, backup } = {}) {
  const steps = plan.steps.filter(inPhase(phase));
  for (const step of steps) {
    const kind = Object.keys(STEP_ACTIONS).find((name) => step[name] !== undefined);
    if (!kind) throw new Error(`Unknown migration step: ${step.text}`);
    log(`  - ${step.text}`);
    STEP_ACTIONS[kind](step[kind], backup);
  }
  return steps;
}
/**
 * Every entry in order, each planned on the files as the entries before it left them, and its steps of `phase` done. Answers the
 * steps done and how many were planned.
 */
function runPhase(root, releaseRoot, due, phase, backup, options) {
  const run = { done: [], planned: 0 };
  for (const { plan } of due) {
    const steps = plan(root, releaseRoot, options);
    run.planned += steps.length;
    run.done.push(...applyMigration({ steps }, { phase, backup }));
  }
  return run;
}
/**
 * The update's migration: the steps marked beforeStop, then `stop()` (the installed Launcher), then the others, each entry planned
 * again after the stop (on what the entries before it wrote); every write kept in `backup`. Answers the steps done and what the stop
 * answered ({ steps: [], stop: null }: nothing to do, nothing stopped).
 */
export function migrateInstallation(root, releaseRoot, options, { backup, stop }) {
  const due = dueMigrationSteps(root, releaseRoot, options);
  const before = runPhase(root, releaseRoot, due, 'beforeStop', backup, options);
  if (!before.planned) return { steps: [], stop: null };
  const stopped = stop();
  return { steps: [...before.done, ...runPhase(root, releaseRoot, due, 'afterStop', backup, options).done], stop: stopped };
}

/** The lines of a plan or a report (its steps as objects or, in the public plan, as their texts): what the migration does (or did) and the notes for afterwards. */
export function migrationLines(plan, { done = false } = {}) {
  if (!plan?.steps?.length) return [];
  const lines = [`Migration (${done ? 'done before the update' : 'done first, before the programs are updated'}): ${plan.steps.length} steps`];
  for (const step of plan.steps) lines.push(`  - ${typeof step === 'string' ? step : step.text}`);
  for (const warning of plan.warnings ?? []) lines.push(`  Note: ${warning}`);
  return lines;
}
