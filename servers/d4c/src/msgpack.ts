/**
 * v0.8.15.133: a MessagePack decoder (https://github.com/msgpack/msgpack/blob/master/spec.md), for RisuAI's older save
 * files (risuai-save.ts). Only decoding; no third-party library. Maps become plain objects (keys as strings), bin
 * becomes a Buffer, the timestamp extension (-1) a number of milliseconds; another extension is kept as
 * { ext: type, data: Buffer }. A 64-bit integer becomes a number (as RisuAI reads it: int64AsType "number").
 */
export class MsgpackError extends Error {}

export function decodeMsgpack(input: Uint8Array): unknown {
    const buffer = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
    let offset = 0;
    const need = (count: number) => { if (offset + count > buffer.length) throw new MsgpackError("The MessagePack data ends early."); };
    const u8 = () => { need(1); return buffer[offset++]!; };
    const take = (count: number) => { need(count); const value = buffer.subarray(offset, offset + count); offset += count; return value; };
    const u16 = () => { need(2); const v = buffer.readUInt16BE(offset); offset += 2; return v; };
    const u32 = () => { need(4); const v = buffer.readUInt32BE(offset); offset += 4; return v; };
    const str = (length: number) => take(length).toString("utf8");
    const array = (length: number): unknown[] => { const items: unknown[] = []; for (let i = 0; i < length; i++) items.push(value()); return items; };
    const map = (length: number): Record<string, unknown> => {
        // Own properties (as JSON.parse makes them): a key "__proto__" is a plain key, not the object's prototype.
        const result: Record<string, unknown> = {};
        for (let i = 0; i < length; i++) {
            const key = String(value());
            Object.defineProperty(result, key, { value: value(), enumerable: true, writable: true, configurable: true });
        }
        return result;
    };
    const ext = (length: number): unknown => {
        need(1);
        const type = buffer.readInt8(offset); offset += 1;
        const data = take(length);
        if (type === -1) {
            if (length === 4) return data.readUInt32BE(0) * 1000;
            if (length === 8) { const high = data.readUInt32BE(0), low = data.readUInt32BE(4); const nanoseconds = high >>> 2, seconds = (high & 0x3) * 2 ** 32 + low; return seconds * 1000 + Math.floor(nanoseconds / 1e6); }
            if (length === 12) return Number(data.readBigInt64BE(4)) * 1000 + Math.floor(data.readUInt32BE(0) / 1e6);
        }
        return { ext: type, data: Buffer.from(data) };
    };
    /** v0.8.22.109 (T54): a byte that starts no MessagePack value (0xc1, the one byte the format never uses). */
    const notMsgpack = (byte: number) => new MsgpackError(`Not MessagePack data (byte 0x${byte.toString(16)} at ${offset - 1}).`);
    /** The values whose size is in their first byte: fixint, negative fixint, fixmap, fixarray, fixstr. */
    const fixed = (byte: number): unknown => {
        if (byte <= 0x7f) return byte;
        if (byte >= 0xe0) return byte - 0x100;
        if ((byte & 0xf0) === 0x80) return map(byte & 0x0f);
        if ((byte & 0xf0) === 0x90) return array(byte & 0x0f);
        return str(byte & 0x1f);
    };
    /** nil, false, true (0xc0–0xc3). */
    const constant = (byte: number): unknown => {
        switch (byte) {
            case 0xc0: return null;
            case 0xc2: return false;
            case 0xc3: return true;
            default: throw notMsgpack(byte);
        }
    };
    /** bin 8/16/32 (a Buffer) and str 8/16/32 (a string). */
    const blob = (byte: number): unknown => {
        switch (byte) {
            case 0xc4: return Buffer.from(take(u8()));
            case 0xc5: return Buffer.from(take(u16()));
            case 0xc6: return Buffer.from(take(u32()));
            case 0xd9: return str(u8());
            case 0xda: return str(u16());
            case 0xdb: return str(u32());
            default: throw notMsgpack(byte);
        }
    };
    /** ext 8/16/32 and fixext 1/2/4/8/16. */
    const extension = (byte: number): unknown => {
        switch (byte) {
            case 0xc7: return ext(u8());
            case 0xc8: return ext(u16());
            case 0xc9: return ext(u32());
            case 0xd4: return ext(1);
            case 0xd5: return ext(2);
            case 0xd6: return ext(4);
            case 0xd7: return ext(8);
            case 0xd8: return ext(16);
            default: throw notMsgpack(byte);
        }
    };
    /** float 32/64, uint 8/16/32/64, int 8/16/32/64. */
    const numeric = (byte: number): number => {
        switch (byte) {
            case 0xca: { need(4); const v = buffer.readFloatBE(offset); offset += 4; return v; }
            case 0xcb: { need(8); const v = buffer.readDoubleBE(offset); offset += 8; return v; }
            case 0xcc: return u8();
            case 0xcd: return u16();
            case 0xce: return u32();
            case 0xcf: { need(8); const v = Number(buffer.readBigUInt64BE(offset)); offset += 8; return v; }
            case 0xd0: { need(1); const v = buffer.readInt8(offset); offset += 1; return v; }
            case 0xd1: { need(2); const v = buffer.readInt16BE(offset); offset += 2; return v; }
            case 0xd2: { need(4); const v = buffer.readInt32BE(offset); offset += 4; return v; }
            case 0xd3: { need(8); const v = Number(buffer.readBigInt64BE(offset)); offset += 8; return v; }
            default: throw notMsgpack(byte);
        }
    };
    /** array 16/32 and map 16/32. */
    const collection = (byte: number): unknown => {
        switch (byte) {
            case 0xdc: return array(u16());
            case 0xdd: return array(u32());
            case 0xde: return map(u16());
            case 0xdf: return map(u32());
            default: throw notMsgpack(byte);
        }
    };
    /** One value: its first byte says which kind it is (v0.8.22.108 and before: one function of every kind, complexity 37). */
    function value(): unknown {
        const byte = u8();
        if (byte < 0xc0 || byte >= 0xe0) return fixed(byte);
        if (byte <= 0xc3) return constant(byte);
        if (byte <= 0xc6 || (byte >= 0xd9 && byte <= 0xdb)) return blob(byte);
        if (byte <= 0xc9 || (byte >= 0xd4 && byte <= 0xd8)) return extension(byte);
        if (byte <= 0xd3) return numeric(byte);
        return collection(byte);
    }
    return value();
}
