import { closeSync, openSync, readSync, statSync } from "node:fs";
import { setImmediate as nextTurn } from "node:timers/promises";
import { promisify } from "node:util";
import { gunzip, inflate, inflateRaw } from "node:zlib";
import { parseJsonBytes } from "./json-bytes.ts";
import { decodeMsgpack } from "./msgpack.ts";

/**
 * v0.8.15.133 (the D4C migration from Risu.AI, an alpha in 0.9): reading RisuAI's save, only reading. The formats
 * were learned from RisuAI's source (risuSave.ts, backuplocal.ts, coldstorage); nothing of it is copied.
 *
 * A save ("database.bin" in RisuAI's app data folder, or "database.risudat" in a local backup) is one of
 * - "RISUSAVE\0" and blocks: [type u8][gzip u8][name length u8][name][length u32 LE][data]; the data (gunzipped when
 *   the flag is 1) is JSON text. ROOT holds the database's fields (and "__directory"); CHARACTER_* one character each;
 *   ROOT_COMPONENT { key, data }; REMOTE { name, type } points to remotes/<name>.local.bin (the block's JSON text);
 *   the rest (presets, modules, plugins, settings) is not needed here;
 * - the older ones: "\0RISUSAVE\0" + 7 (MessagePack), + 8 (compressed MessagePack), + 9 (gzip MessagePack),
 *   "\0\0RISU" + MessagePack, plain MessagePack, or compressed JSON.
 * A local backup (Settings > Backup) is a list of [name length u32 LE][name][data length u32 LE][data]: the assets
 * (by file name), the chats kept in cold storage (coldstorage_<id>.json), and "database.risudat" (last).
 * "encryption.risudat" means the save is encrypted (RisuAI on the web with an account): it cannot be read.
 * T145 (the audit of 0.8.23.16.3, Y16-03; CLAUDE.md 4: no limit on size): a "RISUSAVE\0" save is read a block at a time from
 * where it is (SaveBytes: a part of a file, or bytes), each block expanded by zlib's pool (not on the main thread) and put into
 * the database before the next is read, so a large backup neither holds all its expanded blocks at once nor stops the server's
 * answers (progress, cancel) while it is read; a block's JSON longer than a string can be is read from its bytes (json-bytes.ts).
 */
export class RisuSaveError extends Error {
    readonly code: string;
    constructor(code: string, message: string) { super(message); this.code = code; }
}
export type RisuDatabase = Record<string, unknown> & { characters?: unknown[] };

const BLOCK_HEADER = Buffer.from("RISUSAVE\0", "latin1");
const LEGACY = Buffer.from([0, 82, 73, 83, 85, 83, 65, 86, 69, 0]); // "\0RISUSAVE\0", then 7, 8 or 9
const OLD_RISU = Buffer.from("\0\0RISU", "latin1");
const BlockType = { Root: 1, CharacterWithChat: 2, Remote: 6, CharacterWithoutChat: 7, RootComponent: 8 } as const;
/** v0.8.15.135 (E1341-02): the blocks read; the others (presets, modules, plugins, settings) are skipped unread. */
const NEEDED_BLOCKS: ReadonlySet<number> = new Set([BlockType.Root, BlockType.CharacterWithChat, BlockType.CharacterWithoutChat, BlockType.RootComponent]);
const EXPANSIONS = [promisify(gunzip), promisify(inflate), promisify(inflateRaw)];
/** gzip, zlib or raw deflate (as RisuAI's "decompress" takes any of them). v0.8.23.1 (T98; CLAUDE.md 4: no limit on size): expanded
 * whole, however large (v0.8.15.135 to 0.8.23.0 refused a piece over 256 MiB and a save over 1024 MiB in all, risuTooLarge); data
 * larger than the memory can hold is the memory's error, not a limit of this module. T145: by zlib's pool, not on the main thread. */
export async function decompress(data: Uint8Array): Promise<Buffer> {
    for (const attempt of EXPANSIONS) {
        try { return await attempt(data); }
        catch (error) { if ((error as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE") throw error; /* else the next form */ }
    }
    throw new RisuSaveError("risuUnreadable", "The data is not compressed in a known way.");
}
/** T145: where a save's bytes are, read a piece at a time: a part of a file (fileBytes) or bytes already read (bytesOf). */
export type SaveBytes = { readonly length: number; read(offset: number, length: number): Buffer };
export function bytesOf(input: Uint8Array): SaveBytes {
    const data = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
    return { length: data.length, read: (offset, length) => data.subarray(offset, offset + length) };
}
export function fileBytes(file: string, part: { offset: number; length: number } = { offset: 0, length: statSync(file).size }): SaveBytes {
    return { length: part.length, read: (offset, length) => readBackupEntry(file, { offset: part.offset + offset, length }) };
}
const startsWith = (data: Buffer, head: Buffer) => data.length >= head.length && data.subarray(0, head.length).equals(head);
const plainObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value) && !Buffer.isBuffer(value);

const cutShort = () => new RisuSaveError("risuUnreadable", "The save ends in the middle of a block.");
/** The blocks of a "RISUSAVE\0" save that are used (NEEDED_BLOCKS and the remote pointers), one at a time: each is read from
 * the save and expanded only when it is asked for (T145), the others are passed over unread. */
async function* readBlocks(save: SaveBytes): AsyncGenerator<{ type: number; name: string; data: Buffer }> {
    let offset = BLOCK_HEADER.length;
    while (offset < save.length) {
        if (offset + 3 > save.length) throw cutShort();
        const [type, gzip, nameLength] = save.read(offset, 3) as unknown as [number, number, number];
        offset += 3;
        if (offset + nameLength + 4 > save.length) throw cutShort();
        const nameAndLength = save.read(offset, nameLength + 4);
        const length = nameAndLength.readUInt32LE(nameLength);
        offset += nameLength + 4;
        if (offset + length > save.length) throw cutShort();
        if (NEEDED_BLOCKS.has(type) || type === BlockType.Remote) { // the others are not read, expanded nor parsed (E1341-02)
            const body = save.read(offset, length);
            yield { type, name: nameAndLength.toString("utf8", 0, nameLength), data: gzip === 1 ? await decompress(body) : body };
        }
        offset += length;
    }
}
function blockJson(name: string, data: Buffer): unknown {
    try { return parseJsonBytes(data); } catch { throw new RisuSaveError("risuUnreadable", `The block ${name} is not JSON.`); }
}

/** A block's JSON put into the database: the root's fields (not those of "__"), a Character, or a root component's field. */
function takeBlock(database: RisuDatabase, characters: unknown[], type: number, name: string, data: Buffer): void {
    const value = blockJson(name, data);
    if (type === BlockType.Root && plainObject(value)) {
        for (const [key, item] of Object.entries(value)) if (!key.startsWith("__") && !(key in database)) Object.defineProperty(database, key, { value: item, enumerable: true, writable: true, configurable: true });
    } else if (type === BlockType.CharacterWithChat || type === BlockType.CharacterWithoutChat) {
        characters.push(value);
    } else if (type === BlockType.RootComponent && plainObject(value) && typeof value.key === "string") {
        Object.defineProperty(database, value.key, { value: value.data, enumerable: true, writable: true, configurable: true });
    }
}

/** A remote block's pointer { name, type }, or null when it is not one. */
function remotePointer(data: Buffer): { name: string; type: number } | null {
    let pointer: unknown;
    try { pointer = parseJsonBytes(data); } catch { return null; }
    return plainObject(pointer) && typeof pointer.name === "string" && typeof pointer.type === "number" ? { name: pointer.name, type: pointer.type } : null;
}
type ReadRemote = (name: string) => Buffer | null;
/** The database of a "RISUSAVE\0" save, its remote blocks read with readRemote (one that cannot be read is put into missing).
 * T145: a block is put into the database before the next is read; between blocks the server answers what waits. */
async function decodeBlockSave(save: SaveBytes, readRemote: ReadRemote, missing: string[]): Promise<RisuDatabase> {
    const database: RisuDatabase = {};
    const characters: unknown[] = [];
    for await (const block of readBlocks(save)) {
        if (block.type !== BlockType.Remote) takeBlock(database, characters, block.type, block.name, block.data);
        else takeRemote(database, characters, block, readRemote, missing);
        await nextTurn();
    }
    if (characters.length) database.characters = characters;
    return database;
}
function takeRemote(database: RisuDatabase, characters: unknown[], block: { name: string; data: Buffer }, readRemote: ReadRemote, missing: string[]): void {
    const pointer = remotePointer(block.data);
    if (!pointer) { missing.push(block.name); return; }
    if (!NEEDED_BLOCKS.has(pointer.type)) return; // a remote block of a kind not used is not read (E1341-02)
    const data = readRemote(pointer.name);
    if (data === null) { missing.push(pointer.name); return; }
    takeBlock(database, characters, pointer.type, pointer.name, data);
}

function asDatabase(value: unknown): RisuDatabase {
    if (!plainObject(value)) throw new RisuSaveError("risuUnreadable", "The save does not hold a RisuAI database.");
    return value as RisuDatabase;
}

/** The database of an older save: the legacy header (msgpack, compressed or not), "\0\0RISU", plain msgpack, or compressed JSON or msgpack. */
async function decodeOlderSave(data: Buffer, missing: string[]): Promise<{ database: RisuDatabase; missing: string[] }> {
    try {
        if (startsWith(data, LEGACY) && data.length > LEGACY.length) {
            const kind = data[LEGACY.length], body = data.subarray(LEGACY.length + 1);
            if (kind === 7) return { database: asDatabase(decodeMsgpack(body)), missing };
            if (kind === 8 || kind === 9) return { database: asDatabase(decodeMsgpack(await decompress(body))), missing };
        }
        if (startsWith(data, OLD_RISU)) return { database: asDatabase(decodeMsgpack(data.subarray(OLD_RISU.length))), missing };
        return { database: asDatabase(decodeMsgpack(data)), missing };
    } catch (error) {
        if (error instanceof RisuSaveError && error.code !== "risuUnreadable") throw error;
        try {
            const expanded = await decompress(data);
            try { return { database: asDatabase(parseJsonBytes(expanded)), missing }; }
            catch { return { database: asDatabase(decodeMsgpack(expanded)), missing }; }
        } catch {
            throw new RisuSaveError("risuUnreadable", "This file is not a RisuAI save that can be read.");
        }
    }
}

/**
 * The database of a save. readRemote(name) gives the bytes of remotes/<name>.local.bin (the app data folder), or null;
 * a block it cannot give is reported in missing (its character is not in the database).
 * v0.8.23.1 (CLAUDE.md R24): the two kinds of save are read by functions of their own (decodeBlockSave, decodeOlderSave).
 * T145: a "RISUSAVE\0" save is read from save a block at a time; an older one (one MessagePack or JSON value) whole.
 */
export async function decodeRisuSave(save: SaveBytes, readRemote: ReadRemote = () => null): Promise<{ database: RisuDatabase; missing: string[] }> {
    const missing: string[] = [];
    if (startsWith(save.read(0, Math.min(save.length, BLOCK_HEADER.length)), BLOCK_HEADER)) return { database: await decodeBlockSave(save, readRemote, missing), missing };
    return decodeOlderSave(save.read(0, save.length), missing);
}

/** The entries of a local backup file: name -> where its data is (read with readBackupEntry). */
export type BackupEntries = Map<string, { offset: number; length: number }>;
export function readBackupIndex(file: string): BackupEntries {
    const entries: BackupEntries = new Map();
    const size = statSync(file).size;
    const fd = openSync(file, "r");
    try {
        const head = Buffer.alloc(4);
        let offset = 0;
        while (offset < size) {
            if (offset + 4 > size || readSync(fd, head, 0, 4, offset) !== 4) throw new RisuSaveError("risuNotBackup", "The backup ends in the middle of an entry.");
            const nameLength = head.readUInt32LE(0);
            if (nameLength === 0 || nameLength > 4096 || offset + 4 + nameLength + 4 > size) throw new RisuSaveError("risuNotBackup", "This is not a RisuAI backup.");
            const name = Buffer.alloc(nameLength);
            readSync(fd, name, 0, nameLength, offset + 4);
            readSync(fd, head, 0, 4, offset + 4 + nameLength);
            const length = head.readUInt32LE(0), start = offset + 8 + nameLength;
            if (start + length > size) throw new RisuSaveError("risuNotBackup", "The backup ends in the middle of an entry.");
            entries.set(name.toString("utf8"), { offset: start, length });
            offset = start + length;
        }
    } finally { closeSync(fd); }
    if (!entries.has("database.risudat")) throw new RisuSaveError("risuNotBackup", "This is not a RisuAI backup (no database.risudat).");
    return entries;
}
/** T145: a part of a file is read in pieces (one read takes at most 2 GiB), so a part of any length is read whole. */
const READ_PIECE = 1024 * 1024 * 1024;
export function readBackupEntry(file: string, entry: { offset: number; length: number }): Buffer {
    const data = Buffer.alloc(entry.length);
    const fd = openSync(file, "r");
    try {
        for (let done = 0; done < entry.length;) {
            const read = readSync(fd, data, done, Math.min(entry.length - done, READ_PIECE), entry.offset + done);
            if (read === 0) throw new RisuSaveError("risuNotBackup", "The backup could not be read.");
            done += read;
        }
    } finally { closeSync(fd); }
    return data;
}
/** A cold storage item (compressed JSON). */
export async function decodeColdItem(data: Uint8Array): Promise<unknown> {
    try { return parseJsonBytes(await decompress(data)); } catch { return null; }
}
