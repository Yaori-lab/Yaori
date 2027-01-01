import { mkdir } from "node:fs/promises";
import path from "node:path";
import { placeWritten, writeFileDurable } from "./durable-file.ts";

/**
 * v0.8.22.31: the one way a store of the Character writes the state it holds in memory (a temporary file, made durable, put in
 * the file's place). The stores changed their memory first and saved then; when the save failed, the memory went on holding
 * what the file did not: an invitation delivered again was "already received" and was never saved, and was gone after a
 * restart. When the state cannot be written, `forget` is called before the error goes on: the store lets go of its memory, and
 * its next operation reads the file again.
 */
export async function saveStoreState(file: string, state: unknown, forget: () => void): Promise<void> {
    try {
        await mkdir(path.dirname(file), { recursive: true });
        const temp = `${file}.${process.pid}.tmp`;
        await writeFileDurable(temp, `${JSON.stringify(state, null, 2)}\n`, "utf8");
        await placeWritten(temp, file);
    } catch (error) {
        forget();
        throw error;
    }
}
