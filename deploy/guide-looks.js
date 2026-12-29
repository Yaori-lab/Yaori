// T168: the Concierges and Butlers look like Yaori's mascots, both named Yaori Ai (the Concierge and the Butler), from this version.
// Akane Chat puts a language's picture, name and description (akane-chat/assets/<concierge|butler>/<locale>/) into a Concierge's
// or Butler's card only when it makes the Character; the update keeps every card as the user left it. So Deploy's migration
// gives the installed Concierges and Butlers the release's ones where they are still what an earlier release shipped
// (past-guide-looks.json beside this file); what the user changed is kept:
// - the picture, when the card's picture is one shipped before (`pictures`: the SHA-256 of the picture's IHDR and IDAT data,
//   the same in every card that carries it);
// - the name, when it is a name shipped before for that kind and language (`names`, by "<concierge|butler>/<locale>");
// - the description, when it is one shipped before (`descriptions`: the SHA-256 of the text, line ends made LF and the ends
//   trimmed) and the name is not one the user gave (the release's description says the release's name); otherwise, a Butler's line on how he looks, when the description still holds the line shipped before (`butlerLines`).
// - When the name changed, the line of `formerLines` for the language, with the old name, goes into the description (after the
//   role's lines of the release's description; at the end of one the user wrote), so that the Character takes what it said
//   under the old name (chats, memories) as its own.
// R13: the card is read and written by the release's own code, in a child Node.js (as forkOwners runs the release's files): the
// Character's character-card.ts (its chunks, its card data and how a card data chunk is written) and Heaven's Door's
// provision-card.ts (a card's picture replaced, its card data moved onto the new picture). The card's other data are kept.
// The records' Concierge Counter (`counter`, which earlier versions wrote) goes too: from this version Akane Chat makes no such
// group and reads a record with it as another shape (concierge.ts readConciergeState); the group itself and its chat stay.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { characterSourceDir, serverDir, SERVER_DIRS } from './install-layout.cjs';
import { storedJson, storedObject, storedShape } from './stored-file.cjs';

// A language folder name (a BCP 47 tag; v0.8.15.43: the Japanese dialect folders are gone, the pattern still allows the shape).
// Deploy's guide renewal (deploy.js conciergeGuides) reads the records with the same pattern.
export const LOCALE_FOLDER_PATTERN = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8}){0,3}$/u;
export const GUIDE_KINDS = Object.freeze([
  Object.freeze({ record: 'concierges.json', asset: 'concierge' }),
  Object.freeze({ record: 'butlers.json', asset: 'butler' }),
]);

/** For the entry: the Concierges or Butlers a record of Akane Chat offers, by language (the reason is thrown). */
export function offeredOf(value) {
  const { offered } = storedObject(value);
  if (!offered || typeof offered !== 'object' || Array.isArray(offered)) throw new Error('"offered" is not an object');
  for (const [locale, entry] of Object.entries(offered)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry) || typeof entry.instanceId !== 'string') throw new Error(`"offered.${locale}.instanceId" is not a Character's ID`);
  }
  return offered;
}

/** An entry of past-guide-looks.json for a kind and language; throws, naming it, when the file has none. */
function pastAt(map, key, what) {
  if (!Object.hasOwn(map, key)) throw new Error(`Deploy's past-guide-looks.json has no ${what} for ${key}`);
  return map[key];
}
/** The fingerprint of a description: SHA-256 of the text with LF line ends, its ends trimmed. */
export function descriptionFingerprint(text) { return createHash('sha256').update(text.replace(/\r\n/gu, '\n').trim(), 'utf8').digest('hex'); }

/** What earlier releases shipped (past-guide-looks.json beside this file). */
const pastLooksOf = storedShape({ pictures: ['string'], butlerLines: { '*': 'string' }, names: { '*': ['string'] }, descriptions: { '*': ['string'] }, formerLines: { '*': 'string' } });
function pastLooks() {
  const looks = storedJson(path.join(import.meta.dirname, 'past-guide-looks.json'), pastLooksOf);
  if (!looks) throw new Error('Deploy has no past-guide-looks.json');
  return looks;
}
/** The release's description with the line on the old name after the role's lines (the heading, the role, the name). */
export function withFormerName(description, line) {
  const lines = description.split('\n'), heading = lines.findIndex((text) => text.startsWith('# '));
  const at = heading < 0 ? 0 : Math.min(heading + 3, lines.length);
  return [...lines.slice(0, at), line, ...lines.slice(at)].join('\n');
}
/** A field of the card data that must be a string (R10: another shape stops the update, naming the card). */
function cardText(holder, key, where) {
  if (typeof holder[key] !== 'string') throw new Error(`${where}: the card's "${key}" is not a string`);
  return holder[key];
}
/** For the child program: a card data chunk's fields (the release's cardData) whose name or description is not a string stop the update. */
export function checkCardFields(holder, where) { cardText(holder, 'name', where); cardText(holder, 'description', where); }
/** The card's name made the release's when it is a shipped one; the old name, or null. */
function renamedFrom(card, wanted) {
  const oldName = card.name;
  if (oldName === wanted.name || !wanted.names.includes(oldName)) return null;
  card.name = wanted.name;
  return oldName;
}
/** A description the user wrote, with the release's line on how the Butler looks where the shipped one still is. */
const withButlerLine = (description, line) => (line ? description.split('\n').map((text) => (text === line.from ? line.to : text)).join('\n') : description);
/**
 * The card's description made the release's when it is a shipped one and the name is not one the user chose (the release's
 * description says the release's name), else the Butler's line; told `oldName` when renamed; true when changed.
 */
function describedAnew(card, wanted, oldName, ownName) {
  const description = card.description;
  const former = oldName === null ? null : wanted.formerLine.replaceAll('{old}', oldName);
  let next;
  if (!ownName && wanted.descriptions.includes(descriptionFingerprint(description))) next = former ? withFormerName(wanted.description, former) : wanted.description;
  else next = former ? `${withButlerLine(description, wanted.line).trimEnd()}\n\n${former}` : withButlerLine(description, wanted.line);
  card.description = next;
  return next !== description;
}
/**
 * The update of a card ({ name, description } as the release's loadCharacterCardFromPng reads it) that makes it the release's
 * where it is still shipped (see the head of this file): { name?, description? } for updateCharacterCardInPng, or null.
 */
export function cardUpdate({ name, description }, wanted) {
  const card = { name, description };
  const ownName = name !== wanted.name && !wanted.names.includes(name); // a name the user gave: the description keeps it company
  const oldName = renamedFrom(card, wanted);
  const described = describedAnew(card, wanted, oldName, ownName);
  if (oldName === null && !described) return null;
  return { ...(oldName === null ? {} : { name: card.name }), ...(described ? { description: card.description } : {}) };
}

/** The line on who the Butler is: the line under the description's second heading (the first is his role). */
export function butlerWhoLine(description) {
  const lines = description.split('\n');
  const headings = lines.flatMap((line, index) => (line.startsWith('# ') ? [index] : []));
  return headings.length > 1 ? lines[headings[1] + 1] ?? null : null;
}

/**
 * Run in a child Node.js with the URLs of the release's character-card.ts (the Character's), provision-card.ts (Heaven's Door's),
 * this file, stored-card.ts (the Character's entry for a stored card) and Akane Chat's concierge.ts (guidePicture: the release's
 * picture, shipped as a JPEG, as a PNG) as arguments and the cards ([{ file, assets, pictures, wanted }]) as JSON on stdin: writes [[file, base64], ...] for
 * each card that changes. The installed card is read through the entry first (requiredCharacterCard: a card that is no PNG,
 * has no card data or no name stops the update, naming the file). The card is made in a temporary copy by the release's code: its picture replaced by the release's (guidePicture of `assets`) when it is
 * one of `pictures` (replaceCardPicture), its name and description updated (updateCharacterCardInPng, both card data chunks);
 * an error is written as one line on stderr.
 */
const CARD_LOOKS = `try {
const { parsePngChunks, rawCardMetadata, decodeJson, cardData, loadCharacterCardFromPng, updateCharacterCardInPng } = await import(process.argv[1]);
const { replaceCardPicture } = await import(process.argv[2]);
const { checkCardFields, cardUpdate } = await import(process.argv[3]);
const { requiredCharacterCard } = await import(process.argv[4]);
const { guidePicture } = await import(process.argv[5]);
const { createHash } = await import('node:crypto');
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = await import('node:fs');
const { tmpdir } = await import('node:os');
const { join } = await import('node:path');
let text = ''; for await (const chunk of process.stdin) text += chunk;
const pictureOf = (png) => { const hash = createHash('sha256'); for (const c of parsePngChunks(png)) if (c.type === 'IHDR' || c.type === 'IDAT') hash.update(png.subarray(c.dataStart, c.dataEnd)); return hash.digest('hex'); };
const out = [];
for (const { file, assets, pictures, wanted } of JSON.parse(text)) {
  requiredCharacterCard(file);
  const card = readFileSync(file);
  for (const [keyword, encoded] of rawCardMetadata(card)) checkCardFields(cardData(decodeJson(encoded, file + '#' + keyword).payload), file + '#' + keyword);
  const dir = mkdtempSync(join(tmpdir(), 'yaori-guide-looks-')), copy = join(dir, 'card.png');
  try {
    const newPicture = pictures.includes(pictureOf(card));
    writeFileSync(copy, newPicture ? replaceCardPicture(card, guidePicture(assets)) : card);
    let update;
    try {
      update = cardUpdate(loadCharacterCardFromPng(copy), wanted);
      if (update) updateCharacterCardInPng(copy, update);
    } catch (error) { throw new Error(file + ': ' + error.message); }
    if (!newPicture && !update) continue;
    out.push([file, readFileSync(copy).toString('base64')]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
process.stdout.write(JSON.stringify(out));
} catch (error) { process.stderr.write('\\n' + String(error?.message ?? error).replace(/\\s+/gu, ' ')); process.exit(1); }`;

/** The release's card words for a kind and language: { name, description } (akane-chat/assets/<kind>/<locale>/<kind>.json). */
const releaseWordsOf = storedShape({ name: 'string', description: 'string' });
function releaseWords(assets, kind) {
  const words = storedJson(path.join(assets, `${kind}.json`), releaseWordsOf);
  if (!words) throw new Error(`The release has no ${path.join(assets, `${kind}.json`)}`);
  return words;
}

/** The card job of one offered Concierge or Butler, or null (not installed, no card, or no release picture for the language). */
function guideJob(releaseRoot, kind, locale, file, past) {
  const assets = path.join(serverDir(releaseRoot, SERVER_DIRS.akaneChat), 'assets', kind.asset, locale);
  if (!file || !existsSync(file) || !existsSync(path.join(assets, 'image.jpg'))) return null; // the release's picture (concierge.ts guidePicture)
  const words = releaseWords(assets, kind.asset), key = `${kind.asset}/${locale}`;
  const from = kind.asset === 'butler' ? pastAt(past.butlerLines, locale, 'Butler line') : null;
  const to = from === null ? null : butlerWhoLine(words.description);
  return { file, assets, pictures: past.pictures, kind: kind.asset, locale, wanted: { name: words.name, description: words.description, names: pastAt(past.names, key, 'names'),
    descriptions: pastAt(past.descriptions, key, 'descriptions'), formerLine: pastAt(past.formerLines, locale, 'line on the old name'), line: to && to !== from ? { from, to } : null } };
}
/** The cards written anew by the release's card code (CARD_LOOKS): [[file, bytes], ...]; a release without it, or a run that fails, stops the update. */
function cardsAnew(releaseRoot, jobs) {
  const src = path.join(characterSourceDir(releaseRoot), 'src');
  const rules = [path.join(src, 'character-card.ts'), path.join(serverDir(releaseRoot, SERVER_DIRS.heavensDoor), 'src', 'provision-card.ts')], entry = path.join(src, 'stored-card.ts');
  const picture = path.join(serverDir(releaseRoot, SERVER_DIRS.akaneChat), 'src', 'concierge.ts');
  for (const rule of [...rules, entry, picture]) if (!existsSync(rule)) throw new Error(`The release has no ${rule} (how a card is read and written); nothing was changed`);
  const run = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', CARD_LOOKS, ...rules.map((rule) => pathToFileURL(rule).href), import.meta.url, pathToFileURL(entry).href, pathToFileURL(picture).href],
    { input: JSON.stringify(jobs), encoding: 'utf8', windowsHide: true, maxBuffer: Infinity });
  if (run.status !== 0) throw new Error(`${(run.error?.message ?? run.stderr).trim().split('\n').pop()} (the Concierges' and Butlers' cards were not made the mascots'; nothing was changed)`);
  return JSON.parse(run.stdout).map(([file, base64]) => [file, Buffer.from(base64, 'base64')]);
}
/** The step that writes a record (read once by guideLooks) without the Concierge Counter of an earlier version, or null when it has none. */
function recordStep(file, record) {
  if (!Object.hasOwn(record, 'counter')) return null;
  const kept = { ...record };
  delete kept.counter;
  return { text: `${file}: the Concierge Counter of an earlier version left out, the group and its chat kept (T168)`, write: [file, `${JSON.stringify(kept, null, 2)}\n`] };
}

/**
 * The migration's steps: the records without a Concierge Counter, and one write of each card whose picture, name or description
 * is still a shipped one. `cards` maps each installed Character's instance ID (its folder) to its card (migration.js
 * installedCharacters); an offered one that is not there was deleted (the record still names it).
 */
export function guideLooks(root, releaseRoot, cards) {
  const past = pastLooks();
  const steps = [], jobs = [];
  for (const kind of GUIDE_KINDS) {
    const file = path.join(serverDir(root, SERVER_DIRS.akaneChat), 'data', kind.record);
    const record = storedJson(file, storedObject);
    if (record === null) continue; // no record: none of this kind was offered
    let offered;
    try { offered = offeredOf(record); } catch (error) { throw new Error(`${file}: ${error.message}`); }
    for (const [locale, entry] of Object.entries(offered)) {
      if (!LOCALE_FOLDER_PATTERN.test(locale)) throw new Error(`${file}: "offered.${locale}" is not a language`);
      const job = guideJob(releaseRoot, kind, locale, cards.get(entry.instanceId), past);
      if (job) jobs.push(job);
    }
    const step = recordStep(file, record);
    if (step) steps.push(step);
  }
  const named = new Map(jobs.map((job) => [job.file, job]));
  for (const [file, bytes] of jobs.length ? cardsAnew(releaseRoot, jobs) : []) {
    const job = named.get(file);
    steps.push({ text: `the ${job.kind === 'butler' ? 'Butler' : 'Concierge'} (${job.locale}) in ${file}: the picture, name and words shipped before made Yaori's mascot's (T168)`, write: [file, bytes] });
  }
  return steps;
}
