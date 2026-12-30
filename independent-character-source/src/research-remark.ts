import { mkdir } from "node:fs/promises";
import { storedJson, storedOneOf, storedOrNull, storedShape } from "./stored-file.ts";
import path from "node:path";
import { writeFileDurable } from "./durable-file.ts";
import { promptField } from "./prompt-trust.ts";

/**
 * v0.8.13.53: when the runaway guard stops the Character's own research, the Character says so
 * in its own words, so that it can be seen (as well as the [ERROR] line in its log). The event is kept here until the
 * Character has mentioned it once, in its next utterance in any chat (like the remark after a cyberization).
 */
export type PendingResearchRemark = {
    at: string; question: string | null; detail: string;
    /** v0.8.19.229: "found": a question answered (detail: what was found) with how the Character felt; absent: research stopped. */
    kind?: "stopped" | "found"; feeling?: string;
};

/** The record as `write` writes it: what waits to be said (or null), and when the last one was said (or null). */
const STORED_REMARK = storedShape<{ pending: PendingResearchRemark | null; lastSaidAt: string | null }>({
    pending: storedOrNull({ at: "string", question: storedOrNull("string"), detail: "string", "kind?": storedOneOf("stopped", "found"), "feeling?": "string" }),
    lastSaidAt: storedOrNull("string"),
});

export class ResearchRemarkStore {
    private readonly file: string;
    /** Writes one after another (a stop recorded while a mention is being marked is never lost). */
    private queue: Promise<unknown> = Promise.resolve();
    private serial<T>(work: () => Promise<T>): Promise<T> { const next = this.queue.then(work, work); this.queue = next.catch(() => undefined); return next; }
    constructor(instanceId: string, dataRoot = path.resolve("data/research-remark")) { this.file = path.join(dataRoot, `${instanceId}.json`); }
    private async read(): Promise<{ pending: PendingResearchRemark | null; lastSaidAt: string | null }> {
        // v0.8.22.24 (R10): through the one entry, with the record's shape: nothing to say only when there is no record yet. One
        // that cannot be read is an error naming the file (it was "nothing", and the next stop wrote over it).
        return storedJson(this.file, STORED_REMARK) ?? { pending: null, lastSaidAt: null };
    }
    private async write(value: { pending: PendingResearchRemark | null; lastSaidAt: string | null }): Promise<void> {
        await mkdir(path.dirname(this.file), { recursive: true });
        await writeFileDurable(this.file, JSON.stringify(value, null, 2));
    }
    /** The latest stop replaces an earlier one not yet mentioned (one remark, about the latest). */
    record(remark: PendingResearchRemark): Promise<void> { return this.serial(async () => { const current = await this.read(); await this.write({ ...current, pending: remark }); }); }
    pending(): Promise<PendingResearchRemark | null> { return this.serial(async () => (await this.read()).pending); }
    /** Mentioned: cleared, unless a newer stop was recorded meanwhile. */
    markSaid(at: string): Promise<void> {
        return this.serial(async () => {
            const current = await this.read();
            if (current.pending?.at !== at) return;
            await this.write({ pending: null, lastSaidAt: new Date().toISOString() });
        });
    }
}

/** The private context for the utterance that mentions it. */
export function researchRemarkContext(remark: PendingResearchRemark): string {
    return REMARK_LINES[remarkKind(remark)](remark).join("\n");
}
/** v0.8.19.229: what the remark is about (a remark kept before had no kind: a stop). */
function remarkKind(remark: PendingResearchRemark): "stopped" | "found" { return remark.kind === "found" ? "found" : "stopped"; }
const REMARK_LINES: Record<"stopped" | "found", (remark: PendingResearchRemark) => string[]> = {
    stopped: (remark) => [
        "# Private matter you may mention (not a participant message)",
        `Your own research${remark.question ? ` on "${promptField(remark.question)}"` : ""} kept going round in circles (${promptField(remark.detail)}) and was stopped.`,
        "If you want to talk about it, mention it in this message, in your own words and your usual voice; if it does not fit now or you do not want to, leave it. Do not describe internal mechanisms or logs.",
    ],
    // v0.8.19.229 (stage 2 of the redesign): told only if the Character wants to.
    found: (remark) => [
        "# Private matter you may mention (not a participant message)",
        `In your own research you answered "${promptField(remark.question ?? "")}": ${promptField(remark.detail)} You felt: ${promptField(remark.feeling ?? "")}.`,
        "If you want to talk about it, mention it in this message, briefly, in your own words and your usual voice; if it does not fit now or you do not want to, leave it. Do not describe internal mechanisms or logs.",
    ],
};
