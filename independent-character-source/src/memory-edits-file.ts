import { storedOneOf, storedShape } from "./stored-file.ts";

/**
 * v0.8.22.25 (R10, R13): the USER's edits of a Character's Semantic Knowledge and Acquired Identity that wait for its next
 * start (data/memory-edits.json), described once for the two programs that use the file: Heaven's Door writes it (and reads
 * it to show what waits), the Character reads it and takes out what it applied (the same file in both).
 */
export type KnowledgeEdit = { claimId: string; action: "edit" | "delete" | "add"; text?: string; editedAt: string };
export type IdentityEdit = { identityId: string; action: "edit" | "delete" | "add"; statement?: string; confidence?: number; centrality?: number; editedAt: string };
export type MemoryEditsFile = { schemaVersion: 1; knowledge: KnowledgeEdit[]; identity: IdentityEdit[] };

/**
 * T335 (R13): what the two programs must agree on about an identity's numbers, said once. An identity is a core one (status
 * "active") from this confidence and this centrality up; Heaven's Door says so beside the inputs and the Character decides by them.
 */
export const IDENTITY_CORE = Object.freeze({ confidence: 0.82, centrality: 0.60 });
/**
 * T335: the numbers Heaven's Door's form for a new identity starts with, and the stability the Character gives one the USER
 * added. An addition left as it is is a core one, and it stays one through an ordinary counterexample: at this stability
 * a challenge moves it by the smallest weight there is (challengeIdentity: max(0.15, 1 - stability)).
 */
export const USER_IDENTITY_START = Object.freeze({ confidence: 0.90, centrality: 0.70, stability: 0.85 });
/** T335: whether these numbers make a core identity. */
export function identityIsCore(confidence: number, centrality: number): boolean {
    return confidence >= IDENTITY_CORE.confidence && centrality >= IDENTITY_CORE.centrality;
}

/** The version and the two lists; of each edit the ID, what is done and when, and the parts some edits hold. */
const STORED_EDITS = storedShape<MemoryEditsFile>({
    schemaVersion: storedOneOf(1),
    knowledge: [{ claimId: "string", action: storedOneOf("edit", "delete", "add"), "text?": "string", editedAt: "string" }],
    identity: [{ identityId: "string", action: storedOneOf("edit", "delete", "add"), "statement?": "string", "confidence?": "number", "centrality?": "number", editedAt: "string" }],
});
const wrong = (list: string, index: number, part: string, what: string): never => { throw new Error(`"${list}[${index}].${part}" is ${what}`); };
/** An identity's edit: a statement that is there is not empty, a value that is there is from 0 to 1, and one that is added holds all three. */
function identityEdit(edit: IdentityEdit, index: number): void {
    if (edit.statement !== undefined && !edit.statement.trim()) wrong("identity", index, "statement", "empty");
    for (const part of ["confidence", "centrality"] as const) {
        const value = edit[part];
        if (value !== undefined && !(value >= 0 && value <= 1)) wrong("identity", index, part, "not from 0 to 1");
    }
    if (edit.action !== "add") return;
    for (const part of ["statement", "confidence", "centrality"] as const) if (edit[part] === undefined) wrong("identity", index, part, "not there");
}
/**
 * The file as a shape for the entry (stored-file.ts): what an edit must hold for what it does, as Heaven's Door writes it.
 * Knowledge that is added or edited has its text; a removal nothing more. An edit of an identity holds only what it changes.
 */
export function storedMemoryEdits(value: unknown): MemoryEditsFile {
    const edits = STORED_EDITS(value);
    edits.knowledge.forEach((edit, index) => {
        if (edit.action === "delete") return;
        if (edit.text === undefined) wrong("knowledge", index, "text", "not there");
        else if (!edit.text.trim()) wrong("knowledge", index, "text", "empty");
    });
    edits.identity.forEach(identityEdit);
    return edits;
}
