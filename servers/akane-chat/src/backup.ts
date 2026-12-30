import { existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { platformScript, runHiddenCmd, runShDetached, startedProcessEnv } from "./console-windows.ts";
import { storedJson, storedOneOf, storedOrNull, storedProblem, storedShape, storedText, storedTime } from "./stored-file.ts";
import { zonedDateString, zonedParts } from "./time-zone.ts"; // T330

/**
 * v0.8.19.112 ([Backup] above Recent errors in Settings: a backup on a schedule — every day, every week on a day,
 * every month on a day, at a time — and one at once, which stops the chat and the Characters, backs up and starts them again;
 * [Settings] chooses the folder it is written to). The backup itself is the Launcher's (launcher/backup.js: it stops the Characters
 * and Akane Chat as stop-all does, copies the Yaori folder into <folder>/Yaori-backup-<date>-<time> and starts them
 * again as start-all does, also when the copy failed). Akane Chat keeps the settings (config/settings.json backup), starts the
 * Launcher's backup (at once, or at the time set; the schedule is looked at every 20 seconds, in the time zone of all chats: T330) and shows what
 * it did (launcher/data/backup-latest.json).
 * v0.8.19.114: the scheduled backups keep `keep` generations (the oldest Yaori-autobackup-* beyond it are removed
 * by the Launcher); the Launcher's backup also stops Heaven's Door and D4C and shows a screen of its own (its address in the
 * record, `url`); a failure is recorded by its cause ({ code, detail, path, ... }). The schedule's start is marked
 * (YAORI_BACKUP_SCHEDULED=1), and the backup starts Akane Chat again without a new tab (YAORI_NO_BROWSER=1).
 */
export type BackupEvery = "off" | "day" | "week" | "month";
/**
 * v0.8.19.117: `time` 04:00 by default (the long-term memory's nightly consolidation starts at 3:00); `includeLocalDownloads`
 * (false by default): whether the files the local servers' setups downloaded (models, programs, Python environments under
 * servers/local) are copied too: they are large and some of them may not be passed on under their licenses.
 */
export type BackupSettings = { folder: string; every: BackupEvery; weekday: number; day: number; time: string; keep: number; includeLocalDownloads: boolean };
const EVERY: readonly string[] = ["off", "day", "week", "month"];
export const BACKUP_FIELDS: readonly string[] = ["folder", "every", "weekday", "day", "time", "keep", "includeLocalDownloads"];

export class BackupError extends Error {
    readonly status: number;
    constructor(status: number, message: string) { super(message); this.status = status; }
}

function wholeIn(value: unknown, min: number, max: number, where: string): number {
    if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) throw new Error(`${where}: must be a whole number from ${min} to ${max}.`);
    return value;
}
function everyOf(value: unknown, where: string): BackupEvery {
    if (typeof value !== "string" || !EVERY.includes(value)) throw new Error(`${where}: must be off, day, week or month.`);
    return value as BackupEvery;
}
function timeOf(value: unknown, where: string): string {
    if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/u.test(value)) throw new Error(`${where}: must be a time HH:MM.`);
    return value;
}
/** v0.8.19.117: true or false. */
function flagOf(value: unknown, where: string): boolean {
    if (typeof value !== "boolean") throw new Error(`${where}: must be true or false.`);
    return value;
}
function folderOf(value: unknown, where: string): string {
    if (typeof value !== "string" || value.length > 1000) throw new Error(`${where}: must be a folder path.`);
    return value.trim();
}

/** A backup setting checked: its seven fields, each there (v0.8.22.10: an absent field was taken as the value the product ships with). */
export function checkedBackup(value: unknown, where = "backup"): BackupSettings {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${where}: must be an object.`);
    const raw = value as Record<string, unknown>;
    const unknown = Object.keys(raw).filter((key) => !BACKUP_FIELDS.includes(key));
    if (unknown.length) throw new Error(`${where}: unknown field(s): ${unknown.join(", ")}.`);
    return { folder: folderOf(raw.folder, `${where}.folder`), every: everyOf(raw.every, `${where}.every`), weekday: wholeIn(raw.weekday, 0, 6, `${where}.weekday`), day: wholeIn(raw.day, 1, 31, `${where}.day`), time: timeOf(raw.time, `${where}.time`), keep: wholeIn(raw.keep, 1, Number.MAX_SAFE_INTEGER, `${where}.keep`), includeLocalDownloads: flagOf(raw.includeLocalDownloads, `${where}.includeLocalDownloads`) };
}

/** Why a folder cannot take the backups (null: it can): a full path, outside the Yaori folder. */
export function backupFolderProblem(folder: string, installRoot: string): string | null {
    if (!folder) return "No backup folder is set.";
    if (!path.isAbsolute(folder)) return "The backup folder must be a full path.";
    // v0.8.19.202: as the Launcher's backup.js checks it (isInside): the places themselves, and only a path that climbs out is outside
    const relative = path.relative(realPlace(installRoot), realPlace(folder));
    if (relative === "" || !climbsOut(relative)) return "The backup folder must be outside the Yaori folder.";
    return null;
}
/** A relative path that leaves its starting folder ("..", "../x", or another drive's full path). */
function climbsOut(relative: string): boolean { return relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative); }
/** The place itself (links and junctions followed); the path as it is when it is not there. */
function realPlace(target: string): string {
    const resolved = path.resolve(target);
    try { return realpathSync(resolved); } catch { return resolved; }
}

const pad = (value: number) => String(value).padStart(2, "0");
/**
 * The minute the schedule names at `now` ("YYYY-MM-DD HH:MM"), or null. T330: the schedule's time, day of the week and day of the
 * month are those of `timeZone`, the zone of all chats (the globe of the chat window), not of the device's clock. A month's day past
 * the month's end is its last day (31 is the last day of every month). No folder: nothing is due.
 */
export function backupSlotAt(settings: BackupSettings, now: Date, timeZone: string): string | null {
    if (settings.every === "off" || !settings.folder) return null;
    const at = zonedParts(now, timeZone);
    const time = `${pad(at.hour)}:${pad(at.minute)}`;
    if (time !== settings.time) return null;
    // the calendar day of the zone, counted without any zone: its day of the week, and the last day of its month
    if (settings.every === "week" && new Date(Date.UTC(at.year, at.month - 1, at.day)).getUTCDay() !== settings.weekday) return null;
    const lastDay = new Date(Date.UTC(at.year, at.month, 0)).getUTCDate();
    if (settings.every === "month" && at.day !== Math.min(settings.day, lastDay)) return null;
    return `${zonedDateString(at)} ${time}`;
}

export type BackupFailure = { code: string; detail: string; path?: string; needed?: number; free?: number | null; which?: string; removedPartial?: boolean };
export type BackupStatus = { state: "running" | "done" | "failed"; startedAt: string; finishedAt?: string; folder?: string; copy?: string; error?: BackupFailure; restarted?: boolean; url?: string; stage: string; scheduled: boolean };
export function backupStatusPath(installRoot: string): string { return path.join(installRoot, "launcher", "data", "backup-latest.json"); }
/**
 * v0.8.22.6 (R10): the Launcher's record as Akane Chat reads it: its state and when it began (a time: one that was none made a
 * running backup look hours old, and another could start beside it), and the parts it shows, each of its type when it is there.
 */
const storedBackupStatus = storedShape<BackupStatus>({ state: storedOneOf("running", "done", "failed"), startedAt: storedTime, "finishedAt?": storedTime, "folder?": "string", "copy?": "string", "restarted?": "boolean", "url?": "string", stage: "string", scheduled: "boolean",
    // why a backup failed, as the Launcher writes it (failureOf): its cause and words, and what belongs to the cause (free: null when the drive did not say)
    "error?": { code: "string", detail: "string", "path?": "string", "needed?": "number", "free?": storedOrNull("number"), "which?": "string", "removedPartial?": "boolean" } });
/** What the Launcher's last backup did (null: none yet). v0.8.20.8: a record that cannot be read, or of a state there is not, is an error (it was "none yet"). */
export function readBackupStatus(installRoot: string): BackupStatus | null { return storedJson(backupStatusPath(installRoot), backupStatusOf); }
/**
 * The Launcher writes the record twice: when the backup begins ("running") and when it has ended, and the record of one that
 * has ended always says when, whether the programs were started again and, when it failed, why (launcher/backup.js
 * restartAndRecord, recordFailure). One that has ended without these is not a record the Launcher wrote.
 */
function endedProblem(status: BackupStatus): string | null {
    if (status.state === "running") return null;
    if (status.finishedAt === undefined) return storedProblem("finishedAt", "not there (the backup has ended)");
    if (status.restarted === undefined) return storedProblem("restarted", "not there (the backup has ended)");
    return status.state === "failed" && status.error === undefined ? storedProblem("error", "not there (the backup failed)") : null;
}
function backupStatusOf(value: unknown): BackupStatus {
    const status = storedBackupStatus(value), problem = endedProblem(status);
    if (problem) throw new Error(problem);
    return status;
}

/** Runs the Launcher's backup.cmd (Windows: hidden) / backup.sh in a process of its own, not tied to Akane Chat (it stops it). */
export function runLauncherBackupProcess(launcherDir: string, scheduled?: boolean, platform: NodeJS.Platform = process.platform): void {
    const env = backupEnv(scheduled === true);
    if (platform === "win32") { runHiddenCmd(launcherDir, "backup.cmd", env); return; }
    runShDetached(launcherDir, platformScript("backup.cmd", platform), env);
}
/** The backup's environment: no new tab when it starts the programs again; the schedule marked. */
function backupEnv(scheduled: boolean): NodeJS.ProcessEnv {
    return { ...startedProcessEnv(), YAORI_NO_BROWSER: "1", YAORI_BACKUP_SCHEDULED: scheduled ? "1" : "" };
}

const RUNNING_FOR_AT_MOST_MS = 12 * 60 * 60 * 1000; // a "running" record older than this is one cut by a power cut
let lastStart = 0;
/** Starts the Launcher's backup once; refused while one runs, without a usable folder, or without the Launcher. */
export function startBackup(installRoot: string, settings: BackupSettings, run: (launcherDir: string, scheduled: boolean) => void = runLauncherBackupProcess, now = Date.now(), scheduled?: boolean): void {
    const problem = backupFolderProblem(settings.folder, installRoot);
    if (problem) throw new BackupError(400, problem);
    const status = readBackupStatus(installRoot);
    if (status?.state === "running" && now - Date.parse(status.startedAt) < RUNNING_FOR_AT_MOST_MS) throw new BackupError(409, "A backup is already running.");
    if (now - lastStart < 60_000) throw new BackupError(409, "A backup has just been started.");
    const launcherDir = path.join(installRoot, "launcher");
    if (!existsSync(path.join(launcherDir, "backup.js"))) throw new BackupError(409, `The Launcher's backup was not found: ${launcherDir}`);
    lastStart = now;
    run(launcherDir, scheduled === true);
}

/** `timeZone`: the zone the schedule is counted in (T330: the zone of all chats, config.ts getUiTimeZone; asked at every check, so a change of the globe is followed). */
type BackupScheduleDeps = { slotFile: string; settings: () => BackupSettings; timeZone: () => string; start: () => void; now?: () => Date; everyMs?: number };
/** One check of the schedule: the minute recorded first (so it starts once), then the backup started. */
function scheduleTick(deps: BackupScheduleDeps): void {
    const slot = backupSlotAt(deps.settings(), deps.now ? deps.now() : new Date(), deps.timeZone());
    const before = slotRecord(deps.slotFile);
    if (!slot || before?.trim() === slot) return;
    mkdirSync(path.dirname(deps.slotFile), { recursive: true });
    writeFileSync(deps.slotFile, `${slot}\n`, "utf8");
    try { deps.start(); }
    catch (error) {
        console.error(`[Backup] the backup of ${slot} did not start: ${error instanceof Error ? error.message : String(error)}`);
        putSlotBack(deps.slotFile, before);
    }
}
/** The minute recorded as started (the file's text), or null when nothing is recorded. */
function slotRecord(slotFile: string): string | null { return storedText(slotFile); }
/**
 * v0.8.19.202: a backup that did not start has not used its minute: the record is put back as it was, and the next check of the
 * same minute (20 seconds on) tries again. It used to stay recorded, so what was in the way for a moment cost the day's backup.
 */
function putSlotBack(slotFile: string, before: string | null): void {
    if (before === null) rmSync(slotFile, { force: true }); else writeFileSync(slotFile, before, "utf8");
}
/**
 * The schedule: every 20 seconds, when the minute set has come and was not started yet (`slotFile`, kept across Akane Chat's
 * own restart by that backup), the backup is started. A minute the PC was off or asleep through is not made up for.
 */
export function installBackupSchedule(deps: BackupScheduleDeps): ReturnType<typeof setInterval> {
    // v0.8.19.137 (SA19136-01): a timer's error ends the program (console-log.ts), so nothing of the schedule may throw out of it:
    // a record that cannot be read or written (no right, a full disk, a folder of that name) is said and the backup not started
    const tick = () => {
        try { scheduleTick(deps); } catch (error) { console.error(`[Backup] the schedule could not read or write ${deps.slotFile}: ${error instanceof Error ? error.message : String(error)}`); }
    };
    const timer = setInterval(tick, deps.everyMs ?? 20_000);
    (timer as { unref?: () => void }).unref?.(); // the schedule alone does not keep this program running
    return timer;
}
