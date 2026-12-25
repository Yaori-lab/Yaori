import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

/**
 * v0.8.13.27: "Choose the SillyTavern folder": the browser cannot tell a page where a folder is, so D4C (running on the
 * same Windows PC) shows Windows' own folder dialog and returns the chosen folder. One dialog at a time; null when the
 * user cancels. The title and the starting folder are passed as environment variables, never inside the script.
 * v0.8.19.112 ([Settings] of the backup folder in Settings): shared by D4C and Akane Chat (the same file); `newFolder`
 * shows Windows' [Make New Folder] (the backup folder may be a new one).
 */
export class FolderDialogError extends Error {
    readonly status: number;
    constructor(status: number, message: string) { super(message); this.status = status; }
}

/**
 * v0.8.19.117 (the folder dialog of [Settings] got lost behind other windows): the dialog's owner window is shown (1x1,
 * transparent, top-most, in the taskbar under the dialog's title) and made the foreground window: Windows lets a program that
 * is not in front do that only with the input of the window in front attached (AttachThreadInput), for that moment. The dialog
 * then opens in front of the browser. Shared by the file dialog (file-dialog.ts).
 */
export const OWNER_IN_FRONT: readonly string[] = [
    "Add-Type -AssemblyName System.Windows.Forms",
    "Add-Type -AssemblyName System.Drawing",
    "Add-Type -Namespace YaoriDialog -Name Native -MemberDefinition '[DllImport(\"user32.dll\")] public static extern IntPtr GetForegroundWindow(); [DllImport(\"user32.dll\")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, IntPtr pid); [DllImport(\"kernel32.dll\")] public static extern uint GetCurrentThreadId(); [DllImport(\"user32.dll\")] public static extern bool AttachThreadInput(uint a, uint b, bool attach); [DllImport(\"user32.dll\")] public static extern bool SetForegroundWindow(IntPtr hWnd); [DllImport(\"user32.dll\")] public static extern bool BringWindowToTop(IntPtr hWnd);'",
    "$owner = New-Object System.Windows.Forms.Form",
    "$owner.Text = $env:YAORI_PICK_TITLE",
    "$owner.TopMost = $true",
    "$owner.ShowInTaskbar = $true",
    "$owner.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None",
    "$owner.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen",
    "$owner.Size = New-Object System.Drawing.Size(1, 1)",
    "$owner.Opacity = 0",
    "$owner.Show()",
    "$front = [YaoriDialog.Native]::GetWindowThreadProcessId([YaoriDialog.Native]::GetForegroundWindow(), [IntPtr]::Zero)",
    "$mine = [YaoriDialog.Native]::GetCurrentThreadId()",
    "$attached = ($front -ne 0) -and ($front -ne $mine) -and [YaoriDialog.Native]::AttachThreadInput($mine, $front, $true)",
    "[void][YaoriDialog.Native]::BringWindowToTop($owner.Handle)",
    "[void][YaoriDialog.Native]::SetForegroundWindow($owner.Handle)",
    "$owner.Activate()",
    "if ($attached) { [void][YaoriDialog.Native]::AttachThreadInput($mine, $front, $false) }",
    "[System.Windows.Forms.Application]::DoEvents()",
];

const SCRIPT = [
    "$ErrorActionPreference = 'Stop'",
    "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
    ...OWNER_IN_FRONT, // v0.8.19.117
    "$dialog = New-Object System.Windows.Forms.FolderBrowserDialog",
    "$dialog.Description = $env:YAORI_PICK_TITLE",
    "$dialog.ShowNewFolderButton = ($env:YAORI_PICK_NEW_FOLDER -eq '1')",
    "if ($env:YAORI_PICK_INITIAL -and (Test-Path -LiteralPath $env:YAORI_PICK_INITIAL -PathType Container)) { $dialog.SelectedPath = $env:YAORI_PICK_INITIAL }",
    "if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dialog.SelectedPath) }",
    "$owner.Dispose()",
].join("\n");

/**
 * v0.8.13.64: Linux is supported. On a desktop (DISPLAY or WAYLAND_DISPLAY) the folder dialog of zenity or kdialog is
 * used, whichever is installed; without a desktop or either tool it is 501 and the page shows the path field. The title
 * and the starting folder are passed as arguments to the tool (no shell).
 */
type SpawnLike = typeof spawn;
function linuxDialog(env: NodeJS.ProcessEnv, exists: (command: string) => boolean): { command: string; args: (title: string, initial: string) => string[] } | null {
    if (!env.DISPLAY && !env.WAYLAND_DISPLAY) return null;
    if (exists("zenity")) return { command: "zenity", args: (title, initial) => ["--file-selection", "--directory", `--title=${title}`, ...(initial ? [`--filename=${initial.replace(/\/*$/u, "")}/`] : [])] };
    if (exists("kdialog")) return { command: "kdialog", args: (title, initial) => ["--getexistingdirectory", initial || ".", "--title", title] };
    return null;
}
function commandOnPath(command: string, env: NodeJS.ProcessEnv = process.env): boolean {
    return (env.PATH ?? "").split(path.delimiter).some((dir) => dir && existsSync(path.join(dir, command)));
}
async function pickLinuxFolder(options: { title: string; initial?: string; env?: NodeJS.ProcessEnv; exists?: (command: string) => boolean; spawnFn?: SpawnLike }): Promise<string | null> {
    const env = options.env ?? process.env;
    const dialog = linuxDialog(env, options.exists ?? ((command) => commandOnPath(command, env)));
    if (!dialog) throw new FolderDialogError(501, "No folder dialog is available here (a desktop with zenity or kdialog is needed). Enter the folder path instead.");
    const spawnFn = options.spawnFn ?? spawn;
    return await new Promise<string | null>((resolve, reject) => {
        const child = spawnFn(dialog.command, dialog.args(options.title.slice(0, 200), (options.initial ?? "").slice(0, 1000)), { env });
        let out = "", err = "";
        child.stdout?.on("data", (chunk: Buffer) => { out += chunk.toString("utf8"); });
        child.stderr?.on("data", (chunk: Buffer) => { err += chunk.toString("utf8"); });
        child.on("error", (error) => reject(new FolderDialogError(500, `The folder dialog could not be shown: ${error.message}`)));
        child.on("close", (code) => {
            if (code === 1) { resolve(null); return; } // cancelled
            if (code !== 0) { reject(new FolderDialogError(500, `The folder dialog could not be shown: ${err.trim().slice(0, 300) || `exit ${code}`}`)); return; }
            resolve(out.trim() || null);
        });
    });
}

/**
 * T267: macOS's own dialog (AppleScript's choose folder / choose file, run by osascript, which every Mac has). The kind, the
 * title, the starting folder and the file types are osascript's arguments, never inside the script. osascript comes to the
 * front first, so the dialog opens over the browser. A cancel (AppleScript's error -128) prints nothing: null. Shared by the
 * file dialog (file-dialog.ts).
 */
const MAC_SCRIPT: readonly string[] = [
    "on run argv",
    "set {kindName, promptText, startPath} to {item 1 of argv, item 2 of argv, item 3 of argv}",
    "set fileTypes to {}",
    "if (count of argv) > 3 then set fileTypes to items 4 thru -1 of argv",
    "if startPath is \"\" then set startPath to POSIX path of (path to home folder)",
    "activate",
    "try",
    "if kindName is \"folder\" then",
    "set chosen to choose folder with prompt promptText default location (POSIX file startPath)",
    "else if fileTypes is {} then",
    "set chosen to choose file with prompt promptText default location (POSIX file startPath)",
    "else",
    "set chosen to choose file with prompt promptText default location (POSIX file startPath) of type fileTypes",
    "end if",
    "on error number -128",
    "return \"\"",
    "end try",
    "return POSIX path of chosen",
    "end run",
];
export async function pickOnMac(options: { kind: "folder" | "file"; title: string; initial?: string; types: string[]; env?: NodeJS.ProcessEnv; spawnFn?: SpawnLike; fail: (status: number, message: string) => Error }): Promise<string | null> {
    const initial = (options.initial ?? "").slice(0, 1000);
    const start = initial && existsSync(initial) ? initial : "";
    const args = [...MAC_SCRIPT.flatMap((line) => ["-e", line]), options.kind, options.title.slice(0, 200), start, ...options.types];
    return await new Promise<string | null>((resolve, reject) => {
        const child = (options.spawnFn ?? spawn)("osascript", args, { env: options.env ?? process.env });
        let out = "", err = "";
        child.stdout?.on("data", (chunk: Buffer) => { out += chunk.toString("utf8"); });
        child.stderr?.on("data", (chunk: Buffer) => { err += chunk.toString("utf8"); });
        child.on("error", (error) => reject(options.fail(500, `The ${options.kind} dialog could not be shown: ${error.message}`)));
        child.on("close", (code) => {
            if (code !== 0) { reject(options.fail(500, `The ${options.kind} dialog could not be shown: ${err.trim().slice(0, 300) || `exit ${code}`}`)); return; }
            const chosen = out.trim();
            resolve(chosen ? (chosen.length > 1 ? chosen.replace(/\/$/u, "") : chosen) : null);
        });
    });
}

let open = false;
export async function pickFolder(options: { title: string; initial?: string; newFolder?: boolean; platform?: string; env?: NodeJS.ProcessEnv; exists?: (command: string) => boolean; spawnFn?: SpawnLike }): Promise<string | null> {
    const platform = options.platform ?? process.platform;
    if (platform !== "win32" && platform !== "linux" && platform !== "darwin") throw new FolderDialogError(501, "Choosing a folder with a dialog is supported on Windows, Linux and macOS. Enter the folder path instead.");
    if (open) throw new FolderDialogError(409, "The folder dialog is already open.");
    if (platform !== "win32") {
        open = true;
        try {
            if (platform === "darwin") return await pickOnMac({ kind: "folder", title: options.title, initial: options.initial, types: [], env: options.env, spawnFn: options.spawnFn, fail: (status, message) => new FolderDialogError(status, message) });
            return await pickLinuxFolder(options);
        } finally { open = false; }
    }
    open = true;
    try {
        return await new Promise<string | null>((resolve, reject) => {
            const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(SCRIPT, "utf16le").toString("base64")], {
                windowsHide: true, env: { ...process.env, YAORI_PICK_TITLE: options.title.slice(0, 200), YAORI_PICK_INITIAL: (options.initial ?? "").slice(0, 1000), YAORI_PICK_NEW_FOLDER: String(Number(options.newFolder === true)) },
            });
            let out = "", err = "";
            child.stdout.on("data", (chunk: Buffer) => { out += chunk.toString("utf8"); });
            child.stderr.on("data", (chunk: Buffer) => { err += chunk.toString("utf8"); });
            child.on("error", (error) => reject(new FolderDialogError(500, `The folder dialog could not be shown: ${error.message}`)));
            child.on("close", (code) => {
                if (code !== 0) { reject(new FolderDialogError(500, `The folder dialog could not be shown: ${err.trim().slice(0, 300) || `exit ${code}`}`)); return; }
                const chosen = out.replace(/^﻿/u, "").trim();
                resolve(chosen || null);
            });
        });
    } finally { open = false; }
}
