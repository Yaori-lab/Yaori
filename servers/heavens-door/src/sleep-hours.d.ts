// T300: the types of sleep-hours.js (the same file in the Character and Heaven's Door's editor; Heaven's Door's server re-exports it).
export declare const CLOCK: RegExp;
export declare function hasLivingBrain(family: string | null): boolean;
export interface SleepHours { bedTime: string; wakeTime: string }
export declare function defaultSleepHours(age: number | null): SleepHours;
export declare function ageOn(birthDate: string | null | undefined, today: { year: number; month: number; day: number }): number | null;
export declare function sleepHoursPayload(bedTime: string, wakeTime: string, defaults: SleepHours): { sleepBedTime?: string; sleepWakeTime?: string };
