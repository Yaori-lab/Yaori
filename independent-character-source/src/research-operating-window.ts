import { resolveResearchOperatingSettings, type CognitionSource } from "./cognition.ts";
import { zonedParts } from "./time-zone.ts";

/** Start inclusive, end exclusive; supports overnight schedules without fixed-UTC assumptions. */
export function researchWindowOpen(character: CognitionSource, now: Date, timeZone: string): boolean {
    const settings = resolveResearchOperatingSettings(character);
    if (!settings.enabled || !Number.isFinite(now.getTime())) return false;
    if (settings.allDay) return true;
    const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
    const parts = zonedParts(now, timeZone);
    const current = parts.hour * 60 + parts.minute;
    const start = minutes(settings.startTime), end = minutes(settings.endTime);
    return start < end ? current >= start && current < end : current >= start || current < end;
}

export type ScheduledResearchControl = {
    /** Internal shared stop flag, never accepted from a public HTTP body. */
    stopFlag: SharedArrayBuffer;
    timeZone: string;
};

/** A cooperative stop is latched: a brief conversation cannot disappear while a worker is queued. */
export function scheduledResearchMustYield(character: CognitionSource, control: ScheduledResearchControl, now = new Date()): boolean {
    if (!(control.stopFlag instanceof SharedArrayBuffer) || control.stopFlag.byteLength !== 4) return true;
    const flag = new Int32Array(control.stopFlag);
    if (Atomics.load(flag, 0) !== 0) return true;
    if (!researchWindowOpen(character, now, control.timeZone)) { Atomics.store(flag, 0, 1); return true; }
    return false;
}
