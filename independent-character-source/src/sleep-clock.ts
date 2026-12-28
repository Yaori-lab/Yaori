/**
 * T300: a Character of the type Human or Prosthetic sleeps at night. This is the one place that decides whether it
 * is asleep (sleepState); what speaks or acts on its own asks here (speech.ts for its chats and outside venues, the research scheduler).
 *
 * - Its bedtime and wake-up time are its card's cognition.sleepBedTime / sleepWakeTime, else its age's default (sleep-hours.js
 *   defaultSleepHours), in the app's time zone. The same time for both: it does not sleep.
 * - At bedtime it falls asleep, unless it is in a conversation (someone, itself included, said something in one of its chats
 *   less than CONVERSATION_PAUSE_MS ago): then it stays up and falls asleep when the conversation ends, or earlier when its own
 *   reply says it dozes off (fallAsleep). It wakes up later by as much as it fell asleep after its bedtime.
 * - Spoken to while asleep it does not answer, or talks in its sleep (direct-reply.ts). CALLS_TO_WAKE calls in a row (each less
 *   than CONVERSATION_PAUSE_MS after the one before) wake it up; a schedule reminder wakes it up too (an alarm clock). Woken up,
 *   it falls asleep again when the conversation ends; that does not move its wake-up time.
 *
 * The conversations are its Akane Chat chats (server.ts onMessageCommitted; a social network's timeline does not keep it up).
 * The server starts the clock (setSleepClock) with the app's time zone; without it nobody sleeps. Kept in memory only: after a
 * restart in the night it counts as having fallen asleep at its bedtime.
 */
import { CHARACTERS, ageFromBirthDate } from "./character.ts";
import { cognitionFamily, type CognitionSource } from "./cognition.ts";
import { defaultSleepHours, hasLivingBrain, type SleepHours } from "./sleep-hours.js";
import { isUserMessage } from "./message-kind.ts";
import { isSelfSpeech } from "./speech-traffic.ts";
import { addCalendarDays, wallTimeInstant, zonedDateString, zonedParts } from "./time-zone.ts";
import type { StoredMessage } from "./types.ts";

/** A conversation has ended when nobody has said anything in it for this long (10 minutes: a pause, not a turn of thought). */
export const CONVERSATION_PAUSE_MS = 10 * 60_000;
/** Spoken to again and again: the third call in a row wakes it up. */
export const CALLS_TO_WAKE = 3;

export type { SleepHours };
export type SleepState = {
    /** It is asleep now (woken up and talking: false). */
    asleep: boolean;
    /** Someone (itself included) said something in one of its chats less than CONVERSATION_PAUSE_MS ago. */
    conversing: boolean;
    /** It is past its bedtime and it is still up (talking with someone, or woken up). */
    pastBedtime: boolean;
    /** It was asleep and has been woken up, by what (calls in a row, or a reminder), and is up until the conversation ends (null: not woken). */
    woken: WokenBy | null;
};
export type WokenBy = "calls" | "reminder";
type Night = { bedAt: number; wakeAt: number };
type NightRecord = Night & { fellAsleepAt: number | null; wokenAt: number | null; wokenBy: WokenBy | null; sleptAgainAt: number | null };

const records = new Map<string, NightRecord>();
/** The time zone its nights are counted in, set by the server when the Character starts (null: no clock: nobody sleeps). */
let clockZone: (() => string) | null = null;
export function setSleepClock(zone: (() => string) | null): void { clockZone = zone; }
const lastActivity = new Map<string, number>();

/** The bedtime and wake-up time of a Character (null: its type does not sleep, or both times are the same). */
export function sleepHoursOf(source: CognitionSource & { birthDate?: string }, now = new Date()): SleepHours | null {
    if (!hasLivingBrain(cognitionFamily(source.sex))) return null;
    const own = source.cognition;
    const hours = own?.sleepBedTime && own.sleepWakeTime ? { bedTime: own.sleepBedTime, wakeTime: own.sleepWakeTime }
        : defaultSleepHours(source.birthDate ? ageFromBirthDate(source.birthDate, now) : null);
    return hours.bedTime === hours.wakeTime ? null : hours;
}

/** The night `now` belongs to: the latest bedtime at or before it, and the wake-up time after that bedtime. */
function nightOf(hours: SleepHours, now: number, timeZone: string): Night | null {
    const today = zonedDateString(zonedParts(new Date(now), timeZone));
    for (const offset of [0, -1, -2]) {
        const date = addCalendarDays(today, offset);
        const bedAt = wallTimeInstant(date, hours.bedTime, timeZone);
        if (bedAt === null || bedAt > now) continue;
        const sameDay = hours.wakeTime > hours.bedTime;
        const wakeAt = wallTimeInstant(sameDay ? date : addCalendarDays(date, 1), hours.wakeTime, timeZone);
        return wakeAt === null ? null : { bedAt, wakeAt };
    }
    return null;
}

/** Someone (itself included) said something in one of the Character's chats at `timestamp` (storage's conversation activity). */
export function noteConversation(characterId: string, timestamp: string): void {
    const at = Date.parse(timestamp);
    if (!Number.isFinite(at)) return;
    if (at <= (lastActivity.get(characterId) ?? -Infinity)) return; // an older message caught up with says nothing about tonight
    const record = records.get(characterId);
    if (!record || at >= record.bedAt) settle(characterId, at); // it may have fallen asleep before this, when the conversation before it had ended
    lastActivity.set(characterId, at);
}

/** Its own reply said that it dozes off (direct-reply.ts fallAsleep): it is asleep from now on. */
export function fallAsleep(characterId: string, now = Date.now()): void {
    const record = settle(characterId, now);
    if (!record) return;
    if (record.fellAsleepAt === null) record.fellAsleepAt = now;
    else { record.wokenAt = null; record.wokenBy = null; record.sleptAgainAt = now; }
}

/** It is woken up (calls in a row, or a reminder): up until the conversation ends. */
export function wakeUp(characterId: string, by: WokenBy, now = Date.now()): void {
    const record = settle(characterId, now);
    if (record && record.fellAsleepAt !== null) { record.wokenAt = now; record.wokenBy = by; }
}

/** Whether the Character is asleep now, and why it is up (see SleepState). */
export function sleepState(characterId: string, now = new Date()): SleepState {
    const at = now.getTime();
    const conversing = at - (lastActivity.get(characterId) ?? -Infinity) < CONVERSATION_PAUSE_MS;
    const record = settle(characterId, at);
    if (!record) return { asleep: false, conversing, pastBedtime: false, woken: null };
    // Not asleep since its bedtime: it has stayed up (talking) past it.
    if (record.fellAsleepAt === null) return { asleep: false, conversing, pastBedtime: true, woken: null };
    if (at >= wakeTimeOf(record)) return { asleep: false, conversing, pastBedtime: false, woken: null };
    const woken = record.wokenAt === null ? null : record.wokenBy;
    return { asleep: woken === null, conversing, pastBedtime: woken !== null, woken };
}

/**
 * The calls in a row at the end of a chat since the Character last fell asleep (people's messages; in a 1:1 chat anyone else's).
 * The newest message must be a call: after its own sleep-talk, or another Character speaking in a group, there is none (0).
 * Each call is less than CONVERSATION_PAUSE_MS after the call before it (messages between them that are no calls do not count).
 */
export function callsInRow(characterId: string, history: readonly StoredMessage[], individual: boolean): number {
    const isCall = (message: StoredMessage): boolean => individual ? !isSelfSpeech(message, characterId) : isUserMessage(message);
    const newest = history.at(-1);
    if (!newest || !isCall(newest)) return 0;
    const record = records.get(characterId);
    const since = Math.max(record?.fellAsleepAt ?? Infinity, record?.sleptAgainAt ?? -Infinity);
    let calls = 0, after: number | null = null;
    for (let index = history.length - 1; index >= 0; index--) {
        const message = history[index]!, at = Date.parse(message.timestamp);
        if (!Number.isFinite(at) || at < since) break;
        if (!isCall(message)) continue; // A74-04: what others say between calls does not join them: the pause is between the calls
        if (after !== null && after - at >= CONVERSATION_PAUSE_MS) break;
        after = at; calls++;
    }
    return calls;
}

/** The time it wakes up this night: its wake-up time, later by as much as it fell asleep after its bedtime. */
function wakeTimeOf(record: NightRecord): number {
    return record.wakeAt + Math.max(0, (record.fellAsleepAt ?? record.bedAt) - record.bedAt);
}

function hoursFor(characterId: string, now: Date): SleepHours | null {
    const config = CHARACTERS[characterId]?.config;
    return config ? sleepHoursOf(config, now) : null;
}

/**
 * Brings the Character's record of the night `now` belongs to (its latest bedtime) up to `now`: a new night starts a new record;
 * when the conversation has ended (or there was none) after its bedtime it fell asleep then; woken up, it falls asleep again when
 * that conversation ends. Null: it does not sleep.
 */
function settle(characterId: string, now: number): NightRecord | null {
    const hours = hoursFor(characterId, new Date(now));
    const night = hours && clockZone ? nightOf(hours, now, clockZone()) : null;
    if (!night) { records.delete(characterId); return null; }
    let record = records.get(characterId);
    if (!record || record.bedAt !== night.bedAt) { record = { ...night, fellAsleepAt: null, wokenAt: null, wokenBy: null, sleptAgainAt: null }; records.set(characterId, record); }
    const ended = Math.max(night.bedAt, (lastActivity.get(characterId) ?? -Infinity) + CONVERSATION_PAUSE_MS);
    if (record.fellAsleepAt === null && ended <= now) record.fellAsleepAt = ended;
    // woken up (by calls or a reminder), it falls asleep again when nobody has said anything since for the length of a pause
    const again = record.wokenAt === null ? null : Math.max(record.wokenAt, lastActivity.get(characterId) ?? -Infinity) + CONVERSATION_PAUSE_MS;
    if (again !== null && again <= now) { record.wokenAt = null; record.wokenBy = null; record.sleptAgainAt = again; }
    return record;
}
