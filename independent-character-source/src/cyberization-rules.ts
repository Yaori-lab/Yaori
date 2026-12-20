/**
 * v0.8.13.2: the rules of cyberization (a Human type becomes a Prosthetic body, one way). Heaven's Door (cyberization
 * after a traffic accident) and the Independent Character (cyberization of its own wish) apply the same rules; the two
 * copies of this file (heavens-door/src and independent-character-source/src) are byte-identical and import nothing.
 */
export type CyberizationReason = "accident" | "elective";
/** extensions.yaori.cyberization: when the surgery was and why. Prosthetic bodies only. */
export type CyberizationRecord = { at: string; reason: CyberizationReason };
/** Recovery stage: 0 = the first 24 hours, 1 = the next 24 hours, 2 = from 48 hours on. */
export type CyberizationStage = 0 | 1 | 2;
export const CYBERIZATION_STAGE_MS = 24 * 60 * 60 * 1000;
/** Day 0: the new body types one character per second. */
export const CYBERIZATION_FIRST_DAY_TYPING_SECONDS = 1;
export const CYBERIZABLE_TYPES: readonly string[] = ["male", "female", "diverse"];
const RECORD_FIELDS = new Set(["at", "reason"]);

export function isCyberizableType(sex: unknown): boolean {
    return typeof sex === "string" && CYBERIZABLE_TYPES.includes(sex);
}

/** Validates a stored record (absent: undefined); `at` is kept as an ISO-8601 UTC time. */
export function normalizeCyberizationRecord(value: unknown): CyberizationRecord | undefined {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== "object" || Array.isArray(value)) throw new Error("cyberization must be an object { at, reason }.");
    const raw = value as Record<string, unknown>;
    for (const key of Object.keys(raw)) if (!RECORD_FIELDS.has(key)) throw new Error(`cyberization has an unknown field '${key}'.`);
    const at = typeof raw.at === "string" ? raw.at.trim() : "";
    const ms = /^\d{4}-\d{2}-\d{2}T/u.test(at) ? Date.parse(at) : Number.NaN;
    if (!Number.isFinite(ms)) throw new Error("cyberization.at must be an ISO-8601 date and time.");
    if (raw.reason !== "accident" && raw.reason !== "elective") throw new Error("cyberization.reason must be accident or elective.");
    return { at: new Date(ms).toISOString(), reason: raw.reason };
}

/** The recovery stage at nowMs, in 24-hour windows from the surgery time (a time in the future counts as Day 0). */
export function cyberizationStage(record: Pick<CyberizationRecord, "at">, nowMs = Date.now()): CyberizationStage {
    const elapsed = nowMs - Date.parse(record.at);
    if (!(elapsed >= CYBERIZATION_STAGE_MS)) return 0;
    return elapsed < 2 * CYBERIZATION_STAGE_MS ? 1 : 2;
}

type Cycle = { enabled?: boolean; baselineDay1: string; cycleDays: number };
export type CyberizationSource = { sex?: string; sexChanged?: boolean; reproductive?: { menstrualCycle?: Cycle } & Record<string, unknown> };
export type CyberizedIdentity = {
    sex: "prosthetic";
    preCyberizationSex: "male" | "female" | "diverse";
    /** Only the artificial body's cycle (the former menstrual cycle); absent when there was none or the sex was changed. */
    reproductive?: { menstrualCycle: Cycle };
    cyberization: CyberizationRecord;
};

/**
 * What cyberization changes on a Character (everything else, memory settings and the typing speed included, is kept):
 * the type becomes prosthetic, the pre-cyberization sex is the former Human type, the Human-only body settings (stages,
 * pregnancy, …) are dropped and a menstrual cycle is carried over as the artificial body's cycle (none for a Character
 * whose sex was changed: it has no reproductive function), and the surgery is recorded. sexChanged is not touched.
 */
export function cyberizedIdentity(source: CyberizationSource, at: Date, reason: CyberizationReason): CyberizedIdentity {
    if (!isCyberizableType(source.sex)) throw new Error("Only a Human type (male / female / diverse) can be cyberized.");
    if (!Number.isFinite(at.getTime())) throw new Error("The cyberization time is invalid.");
    if (reason !== "accident" && reason !== "elective") throw new Error("cyberization reason must be accident or elective.");
    const preCyberizationSex = source.sex as CyberizedIdentity["preCyberizationSex"];
    const cycle = source.sexChanged === true ? undefined : source.reproductive?.menstrualCycle;
    return {
        sex: "prosthetic",
        preCyberizationSex,
        ...(cycle ? { reproductive: { menstrualCycle: JSON.parse(JSON.stringify(cycle)) as Cycle } } : {}),
        cyberization: { at: at.toISOString(), reason },
    };
}
