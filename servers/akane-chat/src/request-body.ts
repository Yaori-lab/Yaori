import type { IncomingMessage } from "node:http";

/**
 * A request's body, whatever its size (v0.8.23.3, T102; CLAUDE.md "no limit on sizes"): the one reader of a program's requests.
 * T87 (v0.8.22.108 to v0.8.22.110.1) let a message, history, a card's texts, a lorebook and a picture through whole; the others
 * were refused past 1 MiB (2 MiB on Heaven's Door's relay of the Settings page) until v0.8.23.3. v0.8.23.3.1: one file, the same in
 * Akane Chat and Heaven's Door (each had a second reader: the Character interface, the creation API).
 */
export async function readBody(req: IncomingMessage): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    return Buffer.concat(chunks);
}
