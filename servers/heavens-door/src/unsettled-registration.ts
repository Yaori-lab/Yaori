import { existsSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * v0.8.19.202: a new Character (a creation or a fork) whose registration Akane Chat did not answer about.
 *
 * Akane Chat keeps the registration before it answers, so "no answer" does not say the Character is not registered. Its folder
 * used to be removed all the same; when the registration had in fact been kept, Akane Chat was left with a Character without
 * a folder, which could not start. Now the folder stays, marked with this file, and the question is asked again before the next
 * creation or fork: registered, the mark goes and the Character is as any other; not registered, the folder goes (nothing ever
 * started it); still no answer, it waits.
 */
export const UNSETTLED_FILE = "character-registration-unsettled.json";

export function markUnsettled(directory: string, now = new Date()): void {
    writeFileSync(path.join(directory, UNSETTLED_FILE), `${JSON.stringify({ schemaVersion: 1, since: now.toISOString() }, null, 2)}\n`, "utf8");
}

/** Asks about every marked folder of `root`; what became of each (kept: registered; removed: not registered; waiting: no answer). */
export async function settleUnsettled(root: string, registered: (id: string) => Promise<boolean | null>): Promise<Array<{ id: string; outcome: "kept" | "removed" | "waiting" }>> {
    let names: string[] = [];
    try { names = readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith(".")).map((entry) => entry.name); }
    catch { return []; }
    const settled: Array<{ id: string; outcome: "kept" | "removed" | "waiting" }> = [];
    for (const id of names) {
        const directory = path.join(root, id);
        if (!existsSync(path.join(directory, UNSETTLED_FILE))) continue;
        const answer = await registered(id).catch(() => null);
        if (answer === true) rmSync(path.join(directory, UNSETTLED_FILE), { force: true });
        else if (answer === false) rmSync(directory, { recursive: true, force: true });
        settled.push({ id, outcome: answer === true ? "kept" : answer === false ? "removed" : "waiting" });
    }
    return settled;
}

/** After a registration that failed: the placed folder is removed, or kept and marked when the registration is not known. */
export function undoPlaced(directory: string, registrationUnknown: boolean): void {
    if (registrationUnknown) markUnsettled(directory);
    else rmSync(directory, { recursive: true, force: true });
}
