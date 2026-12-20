import { storedJson } from "./stored-file.ts";
import { storedPubertyFile, type StoredPubertyEvent, type StoredPubertyFile } from "./body-records.ts";
import path from "node:path";
import { localDateTimeToUtc, zonedDateString, zonedParts } from "./time-zone.ts";
import { PUBERTY_EVENT_HOUR, pubertyEventDate, type PubertyKind } from "./puberty-rules.ts";
import { saveStoreState } from "./store-state.ts";

/**
 * v0.8.13.5: menarche / spermarche as bodily life events (only with the reproductive lifecycle feature on).
 *
 * When the Character first finds itself waiting for one (female / 🌈 female side at pre_menarche, male / 🌈 male side
 * at pre_spermarche), it fixes the moment (puberty-rules.ts: 06:00 on the morning after the 12th / 13th birthday, or after
 * the next birthday when that is past) in its own record data/puberty/<instanceId>.json. When the moment comes — or at
 * the next start or check when it was stopped then — it updates its own card (config.ts applyPubertyEvent) with the
 * scheduled time as the event time. Never for a Character whose sex was changed, an artificial body or an AI, and
 * never for a female side with adultPreMenarcheConfirmed (the USER confirmed the adult pre-menarche combination).
 */
export type PubertyConfig = {
    id: string;
    /** v0.8.13.22: optional; without it nothing is scheduled. */
    birthDate?: string;
    sex?: string;
    sexChanged?: boolean;
    reproductive?: { stage?: string; femaleStage?: string; maleStage?: string; adultPreMenarcheConfirmed?: boolean; menarcheAt?: string; spermarcheAt?: string };
};
type ScheduledEvent = StoredPubertyEvent; // v0.8.22.24 (R13): the record's one description (body-records.ts)
type PubertyFile = StoredPubertyFile;

/** The events this Character is waiting for now. */
export function pendingPubertyKinds(config: PubertyConfig): PubertyKind[] {
    if (config.sexChanged || !config.birthDate || !["female", "male", "diverse"].includes(config.sex ?? "")) return [];
    const r = config.reproductive ?? {};
    const femaleStage = config.sex === "female" ? r.stage : config.sex === "diverse" ? r.femaleStage : undefined;
    const maleStage = config.sex === "male" ? r.stage : config.sex === "diverse" ? r.maleStage : undefined;
    const kinds: PubertyKind[] = [];
    if (femaleStage === "pre_menarche" && r.adultPreMenarcheConfirmed !== true) kinds.push("menarche");
    if (maleStage === "pre_spermarche") kinds.push("spermarche");
    return kinds;
}

/** The instant of 06:00 on a local date in the time zone. */
export function pubertyEventInstant(localDate: string, timeZone: string): Date {
    const [year, month, day] = localDate.split("-").map(Number);
    return localDateTimeToUtc({ year: year!, month: month!, day: day!, hour: PUBERTY_EVENT_HOUR }, timeZone);
}

/** When the event will happen, decided at nowMs (the first time the Character waits for it). */
export function schedulePubertyEvent(birthDate: string, kind: PubertyKind, nowMs: number, timeZone: string): Date {
    const date = pubertyEventDate(birthDate, kind, (localDate) => pubertyEventInstant(localDate, timeZone).getTime() <= nowMs);
    return pubertyEventInstant(date, timeZone);
}

export class PubertyStore {
    private readonly file: string;
    private state: PubertyFile | null = null;
    private chain: Promise<unknown> = Promise.resolve();
    constructor(instanceId: string, dataRoot = path.resolve("data/puberty")) { this.file = path.join(dataRoot, `${instanceId}.json`); }
    serial<T>(work: (state: PubertyFile) => T, save = false): Promise<T> {
        const run = this.chain.then(async () => {
            if (!this.state) {
                // v0.8.22.24 (R10): through the one entry, with the record's one shape (body-records.ts): nothing scheduled only
                // when there is no record yet. One of another shape is an error naming the file (it was read as empty, and
                // the next schedule wrote over it).
                this.state = storedJson(this.file, storedPubertyFile) ?? { schemaVersion: 1, scheduled: [] };
            }
            const result = work(this.state);
            if (save) await saveStoreState(this.file, this.state, () => { this.state = null; }); // v0.8.22.31: the one way a store writes its state
            return result;
        });
        this.chain = run.catch(() => undefined);
        return run;
    }
    scheduled(): Promise<ScheduledEvent[]> { return this.serial((state) => structuredClone(state.scheduled)); }
    /** Replaces the schedule (only written when it changed). */
    async replace(next: ScheduledEvent[]): Promise<void> {
        const changed = await this.serial((state) => JSON.stringify(state.scheduled) !== JSON.stringify(next));
        if (changed) await this.serial((state) => { state.scheduled = structuredClone(next); }, true);
    }
}

/**
 * One check: schedules what the Character waits for (kept while the birth date is the same), drops what it no longer
 * waits for, and applies what is due (the event time is the scheduled 06:00, also after downtime). Returns the events
 * applied. Nothing at all while the reproductive lifecycle feature is off.
 */
export async function runPubertyCheck(deps: {
    enabled: boolean;
    configs: readonly PubertyConfig[];
    timeZone: string;
    store: PubertyStore;
    apply: (characterId: string, kind: PubertyKind, at: Date, localDate: string) => Promise<unknown> | unknown;
    nowMs?: number;
    log?: (line: string) => void;
}): Promise<Array<{ characterId: string; kind: PubertyKind; at: string }>> {
    if (!deps.enabled) return [];
    const nowMs = deps.nowMs ?? Date.now();
    const previous = await deps.store.scheduled();
    const next: ScheduledEvent[] = [];
    const due: ScheduledEvent[] = [];
    for (const config of deps.configs) {
        for (const kind of pendingPubertyKinds(config)) {
            const birthDate = config.birthDate!; // pendingPubertyKinds is empty without a birth date
            const kept = previous.find((item) => item.characterId === config.id && item.kind === kind && item.birthDate === birthDate);
            const event = kept ?? { characterId: config.id, kind, birthDate, at: schedulePubertyEvent(birthDate, kind, nowMs, deps.timeZone).toISOString() };
            if (Date.parse(event.at) <= nowMs) due.push(event); else next.push(event);
        }
    }
    const applied: Array<{ characterId: string; kind: PubertyKind; at: string }> = [];
    for (const event of due) {
        const at = new Date(event.at);
        try {
            // null: it does not apply any more (the card changed meanwhile); nothing to record.
            const result = await deps.apply(event.characterId, event.kind, at, zonedDateString(zonedParts(at, deps.timeZone)));
            if (result === null) continue;
            applied.push({ characterId: event.characterId, kind: event.kind, at: event.at });
            (deps.log ?? console.log)(`[Puberty] ${event.characterId}: ${event.kind} (${event.at}).`);
        } catch (error) {
            next.push(event); // tried again at the next check
            console.error(`[Puberty] ${event.characterId}: ${event.kind} could not be recorded: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    await deps.store.replace(next);
    return applied;
}

/** The private bodily fact of the event day: the 24 hours from the event (null otherwise). */
export function pubertyDayContext(name: string, reproductive: PubertyConfig["reproductive"], nowMs = Date.now()): string | null {
    const lines: string[] = [];
    const recent = (value: string | undefined) => { const ms = value ? Date.parse(value) : Number.NaN; return Number.isFinite(ms) && nowMs >= ms && nowMs - ms < 24 * 3_600_000; };
    if (recent(reproductive?.menarcheAt)) lines.push(`- This morning ${name} had menarche: the first menstrual period, a normal stage of growing up.`);
    if (recent(reproductive?.spermarcheAt)) lines.push(`- This morning ${name} had spermarche (the first emission of semen), a normal stage of growing up.`);
    if (!lines.length) return null;
    return [...lines,
        `- This is a private health fact about ${name}'s own body. ${name} does not need to mention it; whether to talk about it, and with whom, is entirely ${name}'s own choice.`].join("\n");
}

/** The current reproductive stage as a neutral fact of the body (null when there is none to state). */
export function reproductiveStageContext(name: string, stages: { female?: string; male?: string }): string | null {
    const lines: string[] = [];
    if (stages.female === "pre_menarche") lines.push(`- ${name} has not had menarche (the first menstrual period) yet.`);
    if (stages.female === "reproductive") lines.push(`- ${name} has had menarche and has menstrual periods.`);
    if (stages.female === "post_menopause") lines.push(`- ${name} is past menopause and no longer has menstrual periods.`);
    if (stages.male === "pre_spermarche") lines.push(`- ${name} has not reached spermarche (the first emission of semen) yet.`);
    if (stages.male === "post_spermarche") lines.push(`- ${name} has reached spermarche (the first emission of semen).`);
    if (!lines.length) return null;
    return [...lines, "- These are neutral facts about the body's development. Do not explain them unless relevant."].join("\n");
}
