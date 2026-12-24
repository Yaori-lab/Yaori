/**
 * v0.8.15.174 (every available image model selectable, xAI among them): a JPEG decoder, so that a picture an
 * image model answers as JPEG (xAI's Grok Imagine; Gemini when it does not give PNG) becomes an RgbaImage and then a PNG
 * like every other picture in Akane Chat (png-image.ts encodePng). Nothing installed: ITU T.81 baseline (SOF0/SOF1,
 * Huffman) and progressive (SOF2) JPEGs, 8-bit samples, 1 (grey) or 3 (YCbCr, or RGB by an Adobe marker) components, any
 * chroma subsampling, restart intervals. Arithmetic coding, 12-bit samples, lossless and CMYK are errors (not guessed).
 */
import type { RgbaImage } from "./png-image.ts";

const ZIGZAG = new Int32Array([
    0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
    35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
]);

/** The first bytes of every JPEG (SOI). */
export function isJpeg(buffer: Buffer): boolean {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
}

type HuffmanNode = { children: (HuffmanNode | number | undefined)[] };
type HuffmanTable = HuffmanNode;

/** A Huffman decoding tree from the code lengths and values of a DHT segment. */
function buildHuffmanTable(codeLengths: Uint8Array, values: Uint8Array): HuffmanTable {
    const root: HuffmanNode = { children: [] };
    let code = 0;
    let k = 0;
    for (let length = 1; length <= 16; length++) {
        for (let i = 0; i < codeLengths[length - 1]; i++) {
            // place `values[k]` at the leaf reached by `code` of `length` bits
            let node = root;
            for (let bit = length - 1; bit >= 0; bit--) {
                const b = (code >> bit) & 1;
                if (bit === 0) node.children[b] = values[k];
                else {
                    let next = node.children[b];
                    if (next === undefined) { next = { children: [] }; node.children[b] = next; }
                    else if (typeof next === "number") throw new Error("JPEG: a Huffman table is broken.");
                    node = next;
                }
            }
            code++;
            k++;
        }
        code <<= 1;
    }
    return root;
}

type Component = {
    id: number; h: number; v: number; tq: number;
    blocksPerLine: number; blocksPerColumn: number;
    blockData: Int16Array; // blocksPerColumnForMcu * blocksPerLineForMcu * 64 coefficients (zig-zag order kept until dequantization)
    blocksPerLineForMcu: number; blocksPerColumnForMcu: number;
    huffmanTableDC?: HuffmanTable; huffmanTableAC?: HuffmanTable;
    pred: number;
    output?: Uint8ClampedArray; // decoded samples, blocksPerLineForMcu*8 wide
};

type Frame = {
    extended: boolean; progressive: boolean; precision: number; scanLines: number; samplesPerLine: number;
    components: Component[]; maxH: number; maxV: number; mcusPerLine: number; mcusPerColumn: number;
};

function prepareComponents(frame: Frame): void {
    let maxH = 1, maxV = 1;
    for (const c of frame.components) { maxH = Math.max(maxH, c.h); maxV = Math.max(maxV, c.v); }
    const mcusPerLine = Math.ceil(frame.samplesPerLine / 8 / maxH);
    const mcusPerColumn = Math.ceil(frame.scanLines / 8 / maxV);
    for (const c of frame.components) {
        c.blocksPerLine = Math.ceil(Math.ceil(frame.samplesPerLine * c.h / maxH) / 8);
        c.blocksPerColumn = Math.ceil(Math.ceil(frame.scanLines * c.v / maxV) / 8);
        c.blocksPerLineForMcu = mcusPerLine * c.h;
        c.blocksPerColumnForMcu = mcusPerColumn * c.v;
        const size = c.blocksPerColumnForMcu * c.blocksPerLineForMcu * 64;
        c.blockData = new Int16Array(size);
    }
    frame.maxH = maxH; frame.maxV = maxV; frame.mcusPerLine = mcusPerLine; frame.mcusPerColumn = mcusPerColumn;
}

/**
 * v0.8.23.44 (R24: decodeScan, 23, by its parts): one scan's reading state (the entropy-coded bits, the end-of-band run
 * and the successive-approximation state) with the decoding of a block per T.81 annexes F and G, and the walk over the
 * scan's blocks and restart intervals. Methods, not closures, so that the hot loop makes no function per scan.
 */
class ScanDecoder {
    readonly data: Buffer;
    offset: number;
    readonly mcusPerLine: number;
    readonly spectralStart: number;
    readonly spectralEnd: number;
    readonly successive: number;
    readonly decodeFn: (c: Component, blockOffset: number) => void;
    mcu = 0;
    bitsData = 0;
    bitsCount = 0;
    eobrun = 0;
    successiveACState = 0;
    successiveACNextValue = 0;
    successiveACRun = 0;

    constructor(data: Buffer, offset: number, frame: Frame, spectralStart: number, spectralEnd: number, successivePrev: number, successive: number) {
        this.data = data;
        this.offset = offset;
        this.mcusPerLine = frame.mcusPerLine;
        this.spectralStart = spectralStart;
        this.spectralEnd = spectralEnd;
        this.successive = successive;
        this.decodeFn = frame.progressive
            ? (spectralStart === 0 ? (successivePrev === 0 ? this.decodeDCFirst : this.decodeDCSuccessive) : (successivePrev === 0 ? this.decodeACFirst : this.decodeACSuccessive))
            : this.decodeBaseline;
    }

    readBit(): number {
        if (this.bitsCount > 0) { this.bitsCount--; return (this.bitsData >> this.bitsCount) & 1; }
        const data = this.data;
        if (this.offset >= data.length) throw new Error("JPEG: the data ends inside a scan.");
        this.bitsData = data[this.offset++];
        if (this.bitsData === 0xff) {
            const next = data[this.offset];
            if (next) {
                if (next === 0xdc) throw new Error("JPEG: DNL is not supported.");
                // a marker (a restart marker, or the next segment) inside the data: the caller takes it from here
                this.offset--;
                throw Object.assign(new Error("JPEG: a marker inside the scan's data."), { marker: true });
            }
            this.offset++; // 0xFF00 is a stuffed 0xFF
        }
        this.bitsCount = 7;
        return (this.bitsData >>> 7) & 1;
    }
    decodeHuffman(tree: HuffmanTable): number {
        let node: HuffmanNode | number | undefined = tree;
        for (;;) {
            node = (node as HuffmanNode).children[this.readBit()];
            if (node === undefined) throw new Error("JPEG: an invalid Huffman code.");
            if (typeof node === "number") return node;
        }
    }
    receive(length: number): number { let n = 0; while (length > 0) { n = (n << 1) | this.readBit(); length--; } return n; }
    receiveAndExtend(length: number): number {
        if (length === 0) return 0;
        if (length === 1) return this.readBit() ? 1 : -1;
        const n = this.receive(length);
        if (n >= 1 << (length - 1)) return n;
        return n + (-1 << length) + 1;
    }

    decodeBaseline(c: Component, blockOffset: number): void {
        const t = this.decodeHuffman(c.huffmanTableDC!);
        const diff = t === 0 ? 0 : this.receiveAndExtend(t);
        c.pred += diff;
        c.blockData[blockOffset] = c.pred;
        let k = 1;
        while (k < 64) {
            const rs = this.decodeHuffman(c.huffmanTableAC!);
            const s = rs & 15, r = rs >> 4;
            if (s === 0) { if (r < 15) break; k += 16; continue; }
            k += r;
            if (k > 63) throw new Error("JPEG: a coefficient index out of range.");
            c.blockData[blockOffset + ZIGZAG[k]] = this.receiveAndExtend(s);
            k++;
        }
    }
    decodeDCFirst(c: Component, blockOffset: number): void {
        const t = this.decodeHuffman(c.huffmanTableDC!);
        const diff = t === 0 ? 0 : this.receiveAndExtend(t) << this.successive;
        c.pred += diff;
        c.blockData[blockOffset] = c.pred;
    }
    decodeDCSuccessive(c: Component, blockOffset: number): void {
        if (this.readBit()) c.blockData[blockOffset] |= 1 << this.successive;
    }
    decodeACFirst(c: Component, blockOffset: number): void {
        if (this.eobrun > 0) { this.eobrun--; return; }
        let k = this.spectralStart;
        while (k <= this.spectralEnd) {
            const rs = this.decodeHuffman(c.huffmanTableAC!);
            const s = rs & 15, r = rs >> 4;
            if (s === 0) {
                if (r < 15) { this.eobrun = this.receive(r) + (1 << r) - 1; break; }
                k += 16; continue;
            }
            k += r;
            if (k > 63) throw new Error("JPEG: a coefficient index out of range.");
            c.blockData[blockOffset + ZIGZAG[k]] = this.receiveAndExtend(s) * (1 << this.successive);
            k++;
        }
    }
    /** An AC refinement scan's block: a run-length code read in the initial state, every coefficient in the band refined. */
    decodeACSuccessive(c: Component, blockOffset: number): void {
        let k = this.spectralStart;
        this.successiveACRun = 0;
        while (k <= this.spectralEnd) {
            if (this.successiveACState === 0) { this.readACSuccessiveCode(c); continue; }
            this.refineACSuccessive(c.blockData, blockOffset + ZIGZAG[k]);
            k++;
        }
        if (this.successiveACState === 4) { this.eobrun--; if (this.eobrun === 0) this.successiveACState = 0; }
    }
    /** The initial state: the next run-length code of a refinement scan, and the state it leads to. */
    readACSuccessiveCode(c: Component): void {
        const rs = this.decodeHuffman(c.huffmanTableAC!);
        const s = rs & 15, r = rs >> 4;
        this.successiveACRun = r;
        if (s === 0) {
            if (r < 15) { this.eobrun = this.receive(r) + (1 << r); this.successiveACState = 4; }
            else { this.successiveACRun = 16; this.successiveACState = 1; }
            return;
        }
        if (s !== 1) throw new Error("JPEG: an invalid ACn encoding.");
        this.successiveACNextValue = this.receiveAndExtend(s);
        this.successiveACState = r ? 2 : 3;
    }
    /** One coefficient in states 1 to 4: a non-zero one gets its correction bit; a zero one counts the run down (1, 2), takes the new value (3) or stays (4, eob). */
    refineACSuccessive(blockData: Int16Array, offsetZ: number): void {
        if (blockData[offsetZ]) {
            const sign = blockData[offsetZ] < 0 ? -1 : 1;
            blockData[offsetZ] += sign * (this.readBit() << this.successive);
            return;
        }
        const state = this.successiveACState;
        if (state === 1 || state === 2) {
            this.successiveACRun--;
            if (this.successiveACRun === 0) this.successiveACState = state === 2 ? 3 : 0;
        } else if (state === 3) {
            blockData[offsetZ] = this.successiveACNextValue << this.successive;
            this.successiveACState = 0;
        }
    }

    /** A non-interleaved scan (one component): its blocks in raster order. */
    decodeBlocks(c: Component, count: number): void {
        for (let n = 0; n < count; n++) {
            const blockRow = (this.mcu / c.blocksPerLine) | 0, blockCol = this.mcu % c.blocksPerLine;
            this.decodeFn(c, 64 * (c.blocksPerLineForMcu * blockRow + blockCol));
            this.mcu++;
        }
    }
    /** An interleaved scan: every component's h by v blocks of each MCU. */
    decodeMcus(components: Component[], count: number): void {
        for (let n = 0; n < count; n++) {
            const mcuRow = (this.mcu / this.mcusPerLine) | 0, mcuCol = this.mcu % this.mcusPerLine;
            for (const c of components) {
                for (let j = 0; j < c.v; j++) {
                    for (let k = 0; k < c.h; k++) this.decodeFn(c, 64 * (c.blocksPerLineForMcu * (mcuRow * c.v + j) + mcuCol * c.h + k));
                }
            }
            this.mcu++;
        }
    }
    /** One restart interval; a marker met inside the data (a restart marker early, or the scan cut short) ends it, and what was read stays. */
    decodeInterval(components: Component[], count: number): void {
        try {
            if (components.length === 1) this.decodeBlocks(components[0], count);
            else this.decodeMcus(components, count);
        } catch (error) {
            if (!(error as { marker?: boolean }).marker) throw error;
        }
    }
    /** After an interval: past a restart marker (RSTn), -1 to go on; else the offset of the marker that ends the scan. */
    endInterval(): number {
        this.bitsCount = 0;
        const markerAt = findNextMarker(this.data, this.offset);
        if (markerAt >= this.data.length - 1) return markerAt;
        const marker = this.data[markerAt + 1];
        if (marker >= 0xd0 && marker <= 0xd7) { this.offset = markerAt + 2; return -1; }
        return markerAt;
    }
}

/**
 * Decodes one scan (SOS) into the components' coefficient blocks; returns the offset after the scan's entropy-coded data.
 * Baseline and progressive (spectral selection and successive approximation) per T.81 annexes F and G.
 */
function decodeScan(data: Buffer, offset: number, frame: Frame, components: Component[], resetInterval: number, spectralStart: number, spectralEnd: number, successivePrev: number, successive: number): number {
    const scan = new ScanDecoder(data, offset, frame, spectralStart, spectralEnd, successivePrev, successive);
    const mcuExpected = components.length === 1 ? components[0].blocksPerLine * components[0].blocksPerColumn : frame.mcusPerLine * frame.mcusPerColumn;
    while (scan.mcu <= mcuExpected) {
        const mcuToRead = resetInterval ? Math.min(mcuExpected - scan.mcu, resetInterval) : mcuExpected;
        if (mcuToRead <= 0) break;
        for (const c of components) c.pred = 0;
        scan.eobrun = 0;
        scan.decodeInterval(components, mcuToRead);
        const markerAt = scan.endInterval();
        if (markerAt >= 0) return markerAt;
    }
    return findNextMarker(data, scan.offset);
}

function findNextMarker(data: Buffer, from: number): number {
    let i = from;
    while (i < data.length - 1) {
        if (data[i] === 0xff && data[i + 1] !== 0) {
            if (data[i + 1] === 0xff) { i++; continue; }
            return i;
        }
        i++;
    }
    return data.length;
}

/**
 * T54 (from buildComponentData): the separable float IDCT of one dequantized block. The rows go into tmp[0..63], then the columns
 * give the block's 8-bit samples (rounded, clamped to 0-255) in tmp[64..127], row by row.
 */
function inverseTransformBlock(block: Float32Array, cos: Float32Array, tmp: Float32Array): void {
    // rows: tmp[y][x] = sum_u cos[x][u] * block[y][u]  (block index = v*8+u in natural order: row v, column u)
    for (let v = 0; v < 8; v++) {
        for (let x = 0; x < 8; x++) {
            let s = 0;
            for (let u = 0; u < 8; u++) s += cos[x * 8 + u] * block[v * 8 + u];
            tmp[v * 8 + x] = s / 2;
        }
    }
    // columns
    for (let x = 0; x < 8; x++) {
        for (let y = 0; y < 8; y++) {
            let s = 0;
            for (let v = 0; v < 8; v++) s += cos[y * 8 + v] * tmp[v * 8 + x];
            const sample = s / 2 + 128;
            tmp[64 + y * 8 + x] = sample < 0 ? 0 : sample > 255 ? 255 : Math.round(sample);
        }
    }
}

/** Dequantizes and inverse-transforms every block of a component into 8-bit samples (a separable float IDCT). */
function buildComponentData(c: Component, quantization: Uint16Array): Uint8ClampedArray {
    const blocksPerLine = c.blocksPerLineForMcu, blocksPerColumn = c.blocksPerColumnForMcu;
    const lineWidth = blocksPerLine * 8;
    const output = new Uint8ClampedArray(lineWidth * blocksPerColumn * 8);
    const block = new Float32Array(64);
    const tmp = new Float32Array(128); // T54: 0-63 the rows' sums, 64-127 the block's samples
    const cos = new Float32Array(64);
    for (let x = 0; x < 8; x++) for (let u = 0; u < 8; u++) cos[x * 8 + u] = (u === 0 ? Math.SQRT1_2 : 1) * Math.cos(((2 * x + 1) * u * Math.PI) / 16);
    for (let blockRow = 0; blockRow < blocksPerColumn; blockRow++) {
        for (let blockCol = 0; blockCol < blocksPerLine; blockCol++) {
            const offset = 64 * (blocksPerLine * blockRow + blockCol);
            for (let i = 0; i < 64; i++) block[i] = c.blockData[offset + i] * quantization[i];
            inverseTransformBlock(block, cos, tmp);
            // columns of tmp are the block's samples: written at the block's place in the component
            for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) output[(blockRow * 8 + y) * lineWidth + blockCol * 8 + x] = tmp[64 + y * 8 + x];
        }
    }
    return output;
}

/** What the segments read so far gave (the tables, the frame, the restart interval, Adobe's colour transform), and where the reading is. */
type JpegState = { data: Buffer; offset: number; quantizationTables: Uint16Array[]; huffmanTablesAC: HuffmanTable[]; huffmanTablesDC: HuffmanTable[]; frame: Frame | null; resetInterval: number; adobeTransform: number | null };

function readUint16(state: JpegState): number { const v = state.data.readUInt16BE(state.offset); state.offset += 2; return v; }
/** A segment's bytes (after its length); one that runs past the end of the file is an error. */
function readSegment(state: JpegState): Buffer {
    const length = readUint16(state);
    if (length < 2 || state.offset + length - 2 > state.data.length) throw new Error("JPEG: a segment runs past the end of the file.");
    const segment = state.data.subarray(state.offset, state.offset + length - 2);
    state.offset += length - 2;
    return segment;
}
/** The next marker of the file (bytes that are no marker, and fill bytes, are passed over); the file ending first is an error. */
function nextMarker(state: JpegState): number {
    for (;;) {
        if (state.offset >= state.data.length) throw new Error("JPEG: the file ends before the image does.");
        if (state.data[state.offset] !== 0xff) { state.offset++; continue; } // garbage between segments
        const marker = state.data[state.offset + 1];
        state.offset += 2;
        if (marker === 0xff) { state.offset--; continue; }
        return marker;
    }
}
/** APPn: only Adobe's (APP14) says something the decoding needs: whether three components are YCbCr or RGB. */
function readApp(state: JpegState, marker: number): void {
    const segment = readSegment(state);
    if (marker === 0xee && segment.length >= 12 && segment.toString("latin1", 0, 5) === "Adobe") state.adobeTransform = segment[11];
}
/** DQT: the quantization tables of the segment (8- or 16-bit values, in zigzag order). */
function readQuantizationTables(state: JpegState): void {
    const segment = readSegment(state);
    let p = 0;
    while (p < segment.length) {
        const spec = segment[p++];
        const precision16 = spec >> 4 === 1;
        const tableId = spec & 15;
        if (tableId > 3) throw new Error("JPEG: an invalid quantization table id.");
        const table = new Uint16Array(64);
        for (let j = 0; j < 64; j++) {
            if (precision16) { table[ZIGZAG[j]] = segment.readUInt16BE(p); p += 2; } else table[ZIGZAG[j]] = segment[p++];
        }
        state.quantizationTables[tableId] = table;
    }
}
/** SOF0 (baseline), SOF1 (extended sequential), SOF2 (progressive): the one frame, checked for what is supported, with its components. */
function readFrame(state: JpegState, marker: number): void {
    if (state.frame) throw new Error("JPEG: only one frame is supported.");
    const segment = readSegment(state);
    const precision = segment[0];
    if (precision !== 8) throw new Error(`JPEG: ${precision}-bit samples are not supported (8-bit only).`);
    const scanLines = segment.readUInt16BE(1), samplesPerLine = segment.readUInt16BE(3);
    if (!scanLines || !samplesPerLine) throw new Error("JPEG: the image has no size (DNL is not supported).");
    const count = segment[5];
    if (count !== 1 && count !== 3) throw new Error(`JPEG: ${count} components are not supported (greyscale or YCbCr/RGB only; CMYK is not read).`);
    const components: Component[] = [];
    let p = 6;
    for (let i = 0; i < count; i++) {
        const id = segment[p], hv = segment[p + 1], tq = segment[p + 2];
        p += 3;
        const h = hv >> 4, v = hv & 15;
        if (h < 1 || h > 4 || v < 1 || v > 4) throw new Error("JPEG: an invalid sampling factor.");
        components.push({ id, h, v, tq, blocksPerLine: 0, blocksPerColumn: 0, blockData: new Int16Array(0), blocksPerLineForMcu: 0, blocksPerColumnForMcu: 0, pred: 0 });
    }
    state.frame = { extended: marker === 0xc1, progressive: marker === 0xc2, precision, scanLines, samplesPerLine, components, maxH: 1, maxV: 1, mcusPerLine: 0, mcusPerColumn: 0 };
    prepareComponents(state.frame);
}
/** DHT: the Huffman tables of the segment (DC and AC, by their number). */
function readHuffmanTables(state: JpegState): void {
    const segment = readSegment(state);
    let p = 0;
    while (p < segment.length) {
        const spec = segment[p++];
        const codeLengths = new Uint8Array(16);
        let total = 0;
        for (let j = 0; j < 16; j++) { codeLengths[j] = segment[p++]; total += codeLengths[j]; }
        const values = new Uint8Array(total);
        for (let j = 0; j < total; j++) values[j] = segment[p++];
        const table = buildHuffmanTable(codeLengths, values);
        if (spec >> 4 === 0) state.huffmanTablesDC[spec & 15] = table; else state.huffmanTablesAC[spec & 15] = table;
    }
}
/** A scan's components each have the Huffman tables the scan needs of them (DC for a first DC scan, AC for the AC scans). */
function checkScanTables(frame: Frame, components: readonly Component[], spectralStart: number, successivePrev: number): void {
    for (const c of components) {
        const needsDC = !frame.progressive || spectralStart === 0;
        const needsAC = !frame.progressive || spectralStart > 0;
        if (needsDC && successivePrev === 0 && !c.huffmanTableDC) throw new Error("JPEG: a scan uses a DC Huffman table that was not defined.");
        if (needsAC && !c.huffmanTableAC) throw new Error("JPEG: a scan uses an AC Huffman table that was not defined.");
    }
}
/** SOS: the scan's header (its components with their tables, the spectral selection, the successive approximation), then its data. */
function readScan(state: JpegState): void {
    const { data, frame } = state;
    if (!frame) throw new Error("JPEG: a scan before the frame header.");
    readUint16(state); // length
    const count = data[state.offset++];
    const components: Component[] = [];
    for (let i = 0; i < count; i++) {
        const id = data[state.offset++], tables = data[state.offset++];
        const c = frame.components.find((item) => item.id === id);
        if (!c) throw new Error("JPEG: a scan names an unknown component.");
        c.huffmanTableDC = state.huffmanTablesDC[tables >> 4];
        c.huffmanTableAC = state.huffmanTablesAC[tables & 15];
        components.push(c);
    }
    const spectralStart = data[state.offset++], spectralEnd = data[state.offset++], a = data[state.offset++];
    const successivePrev = a >> 4, successive = a & 15;
    checkScanTables(frame, components, spectralStart, successivePrev);
    state.offset = decodeScan(data, state.offset, frame, components, state.resetInterval, spectralStart, spectralEnd, successivePrev, successive);
}
/** Markers that stand alone, without a segment: SOI again, RSTn outside a scan, TEM. */
const standsAlone = (marker: number): boolean => marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01;
/** The frames that are not read: lossless, hierarchical, arithmetic-coded. */
const unsupportedFrame = (marker: number): boolean => marker === 0xc3 || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf);
/** What follows one marker is read into the state: its tables, the frame, a scan; anything else with a length is passed over. */
function readMarker(state: JpegState, marker: number): void {
    if (standsAlone(marker)) return;
    if (marker >= 0xe0 && marker <= 0xef) { readApp(state, marker); return; }
    if (marker === 0xdb) { readQuantizationTables(state); return; }
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) { readFrame(state, marker); return; }
    if (unsupportedFrame(marker)) throw new Error("JPEG: lossless, hierarchical and arithmetic-coded JPEGs are not supported.");
    if (marker === 0xc4) { readHuffmanTables(state); return; }
    if (marker === 0xdd) { readUint16(state); state.resetInterval = readUint16(state); return; } // DRI
    if (marker === 0xda) { readScan(state); return; }
    if (marker === 0xdc) throw new Error("JPEG: DNL is not supported.");
    readSegment(state); // COM, and any other marker with a length
}
/** One component (greyscale) as RGBA. */
function greyImage(frame: Frame): RgbaImage {
    const { samplesPerLine: width, scanLines: height } = frame;
    const out = new Uint8Array(width * height * 4);
    const c = frame.components[0];
    const lineWidth = c.blocksPerLineForMcu * 8;
    const scaleX = c.h / frame.maxH, scaleY = c.v / frame.maxV;
    for (let y = 0; y < height; y++) {
        const sy = (y * scaleY) | 0;
        for (let x = 0; x < width; x++) {
            const v = c.output![sy * lineWidth + ((x * scaleX) | 0)];
            const o = (y * width + x) * 4;
            out[o] = v; out[o + 1] = v; out[o + 2] = v; out[o + 3] = 255;
        }
    }
    return { width, height, data: out };
}
/** Three components as RGBA, each upsampled to the image's size; `transform`: they are YCbCr (else RGB as they are). */
function colourImage(frame: Frame, transform: boolean): RgbaImage {
    const { samplesPerLine: width, scanLines: height } = frame;
    const out = new Uint8Array(width * height * 4);
    const [c0, c1, c2] = frame.components;
    const sample = (c: Component, x: number, y: number) => {
        const lineWidth = c.blocksPerLineForMcu * 8;
        const sx = ((x * c.h) / frame.maxH) | 0, sy = ((y * c.v) / frame.maxV) | 0;
        return c.output![sy * lineWidth + sx];
    };
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const Y = sample(c0, x, y), Cb = sample(c1, x, y), Cr = sample(c2, x, y);
            const o = (y * width + x) * 4;
            if (transform) {
                out[o] = clamp(Y + 1.402 * (Cr - 128));
                out[o + 1] = clamp(Y - 0.344136 * (Cb - 128) - 0.714136 * (Cr - 128));
                out[o + 2] = clamp(Y + 1.772 * (Cb - 128));
            } else { out[o] = Y; out[o + 1] = Cb; out[o + 2] = Cr; }
            out[o + 3] = 255;
        }
    }
    return { width, height, data: out };
}

/**
 * Decodes a JPEG (baseline or progressive, 8-bit, 1 or 3 components) into RGBA. Errors name what is not supported; no
 * limit on the size of the picture (v0.8.23.0). v0.8.19.203: the reading of each kind of segment, and the two ways of making the picture,
 * are functions of their own (it was one function of 160 lines).
 */
export function decodeJpeg(data: Buffer): RgbaImage {
    if (!isJpeg(data)) throw new Error("JPEG: not a JPEG file (no SOI marker).");
    const state: JpegState = { data, offset: 2, quantizationTables: [], huffmanTablesAC: [], huffmanTablesDC: [], frame: null, resetInterval: 0, adobeTransform: null };
    for (let marker = nextMarker(state); marker !== 0xd9; marker = nextMarker(state)) readMarker(state, marker); // until EOI
    const frame = state.frame;
    if (!frame) throw new Error("JPEG: no frame header (SOF) was found.");
    // samples per component, then colour conversion and upsampling
    for (const c of frame.components) {
        const table = state.quantizationTables[c.tq];
        if (!table) throw new Error("JPEG: a component uses a quantization table that was not defined.");
        c.output = buildComponentData(c, table);
    }
    if (frame.components.length === 1) return greyImage(frame);
    return colourImage(frame, state.adobeTransform !== null ? state.adobeTransform !== 0 : true); // YCbCr unless Adobe says RGB
}

function clamp(v: number): number { return v < 0 ? 0 : v > 255 ? 255 : Math.round(v); }

/** The width and height from the frame header alone (SOF0/1/2), or an Error. */
export function jpegDimensions(data: Buffer): { width: number; height: number } {
    if (!isJpeg(data)) throw new Error("JPEG: not a JPEG file (no SOI marker).");
    let offset = 2;
    while (offset + 4 <= data.length) {
        if (data[offset] !== 0xff) { offset++; continue; }
        const marker = data[offset + 1];
        if (marker === 0xff) { offset++; continue; }
        if (standaloneMarker(marker)) { offset += 2; continue; }
        if (marker === 0xd9 || marker === 0xda) break;
        const length = data.readUInt16BE(offset + 2);
        if (frameHeaderMarker(marker)) {
            if (offset + 9 > data.length) break;
            return { height: data.readUInt16BE(offset + 5), width: data.readUInt16BE(offset + 7) };
        }
        offset += 2 + length;
    }
    throw new Error("JPEG: no frame header (SOF) was found.");
}

/** A marker with no length after it (SOI, TEM, RST0-7): jpegDimensions steps over its two bytes. Split from it (T54, R24). */
function standaloneMarker(marker: number): boolean {
    return marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);
}

/** A frame header whose size jpegDimensions reads (SOF0, SOF1, SOF2). Split from it (T54, R24). */
function frameHeaderMarker(marker: number): boolean {
    return marker === 0xc0 || marker === 0xc1 || marker === 0xc2;
}
