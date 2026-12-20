/**
 * v0.8.15.98 (up to the Character): the Character may attach text files (.txt, .md) to what it posts in a venue, when
 * it wants to. It writes each file in its utterance as a block:
 *
 *     [[file name.md]]
 *     …the file's text…
 *     [[/file]]
 *
 * The blocks are taken out of the utterance; what remains is the note's text. A block that is not well formed (unclosed,
 * another kind, a name with a path, empty, too many) is an error and nothing is posted — the utterance is not
 * cut or posted half (no silent change). The chat keeps the utterance as written, so the Character remembers its files.
 */
export const MAX_VENUE_FILES = 4;
// v0.8.23.4.1 (T87): a file of any size (until then at most 1 MiB; the venue's own server may still refuse a large one, and then nothing is posted).

export type VenueFile = { name: string; type: "text/markdown" | "text/plain"; bytes: Buffer };

const OPEN = /^\[\[file ([^\]\r\n]+)\]\][ \t]*$/u;
const CLOSE = /^\[\[\/file\]\][ \t]*$/u;
const NAME = /^[^\\/:*?"<>|\u0000-\u001f]{1,96}\.(?:md|txt)$/iu;

/** v0.8.23.4.1 (R24: splitVenueFiles, 16, by its parts): a file's lines up to its [[/file]], and the index of that line. */
function fileBlock(lines: readonly string[], start: number, name: string): { body: string[]; end: number } {
    for (let index = start; index < lines.length; index += 1) {
        if (CLOSE.test(lines[index]!.trim())) return { body: lines.slice(start, index), end: index };
    }
    throw new Error(`The file ${name} has no [[/file]]; nothing is posted.`);
}
/** v0.8.23.4.1 (R24: splitVenueFiles, 16, by its parts): one file, its text without the empty lines around it; empty is an error. */
function venueFile(name: string, body: readonly string[]): VenueFile {
    // v0.8.15.108: the empty lines around the text dropped without a regular expression (`\n+$` rescanned each run).
    let first = 0, last = body.length;
    while (first < last && body[first] === "") first += 1;
    while (last > first && body[last - 1] === "") last -= 1;
    const bytes = Buffer.from(body.slice(first, last).join("\n") + "\n", "utf8");
    if (bytes.length <= 1) throw new Error(`The file ${name} is empty; nothing is posted.`);
    return { name, type: name.toLowerCase().endsWith(".md") ? "text/markdown" : "text/plain", bytes };
}
export function splitVenueFiles(content: string): { text: string; files: VenueFile[] } {
    const lines = content.split(/\r?\n/u);
    const text: string[] = [];
    const files: VenueFile[] = [];
    for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index]!;
        if (CLOSE.test(line.trim())) throw new Error("A [[/file]] without its [[file …]]; nothing is posted.");
        const open = OPEN.exec(line.trim());
        if (!open) { text.push(line); continue; }
        const name = open[1]!.trim();
        if (!NAME.test(name) || name.startsWith(".")) throw new Error(`The file name "${name}" is not a plain .txt or .md name; nothing is posted.`);
        const block = fileBlock(lines, index + 1, name);
        index = block.end;
        files.push(venueFile(name, block.body));
        if (files.length > MAX_VENUE_FILES) throw new Error(`More than ${MAX_VENUE_FILES} files in one note; nothing is posted.`);
    }
    return { text: text.join("\n").trim(), files };
}
