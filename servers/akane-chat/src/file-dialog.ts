import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { OWNER_IN_FRONT } from "./folder-dialog.ts";

/**
 * v0.8.18.7 (in the local servers' screen a file is not typed by hand: chosen with the mouse or touch only, as in the other screens): [Browse...] of "Local LLM settings". A browser cannot tell a page where a file is, so Akane Chat (running on
 * the same PC) shows the PC's own file dialog and returns the chosen file, as D4C does for a folder (d4c/src/folder-dialog.ts):
 * Windows' OpenFileDialog, or on a Linux desktop zenity or kdialog. One dialog at a time; null when the user cancels. The
 * title, the filter and the starting folder are passed as environment variables or arguments, never inside a script.
 * The filter is the window's (servers/local/setup/i18n: "description|patterns|description|patterns").
 */
export class FileDialogError extends Error {
    readonly status: number;
    constructor(status: number, message: string) { super(message); this.status = status; }
}

const SCRIPT = [
    "$ErrorActionPreference = 'Stop'",
    "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
    ...OWNER_IN_FRONT, // v0.8.19.117: the dialog in front (folder-dialog.ts)
    "$dialog = New-Object System.Windows.Forms.OpenFileDialog",
    "$dialog.Title = $env:YAORI_PICK_TITLE",
    "if ($env:YAORI_PICK_FILTER) { $dialog.Filter = $env:YAORI_PICK_FILTER }",
    "if ($env:YAORI_PICK_INITIAL -and (Test-Path -LiteralPath $env:YAORI_PICK_INITIAL -PathType Container)) { $dialog.InitialDirectory = $env:YAORI_PICK_INITIAL }",
    "if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dialog.FileName) }",
    "$owner.Dispose()",
].join("\n");

/** The window's filter as pairs: "A (*.exe)|*.exe|B|*.a;*.b" → [["A (*.exe)", ["*.exe"]], ["B", ["*.a", "*.b"]]]. */
export function filterPairs(filter: string): Array<[string, string[]]> {
    const parts = String(filter || "").split("|");
    const pairs: Array<[string, string[]]> = [];
    for (let index = 0; index + 1 < parts.length; index += 2) {
        const patterns = parts[index + 1]!.split(";").map((item) => item.trim()).filter(Boolean);
        if (patterns.length) pairs.push([parts[index]!.trim(), patterns]);
    }
    return pairs;
}

type SpawnLike = typeof spawn;
function linuxDialog(env: NodeJS.ProcessEnv, exists: (command: string) => boolean): { command: string; args: (title: string, filter: string, initial: string) => string[] } | null {
    if (!env.DISPLAY && !env.WAYLAND_DISPLAY) return null;
    if (exists("zenity")) return { command: "zenity", args: (title, filter, initial) => ["--file-selection", `--title=${title}`, ...filterPairs(filter).map(([name, patterns]) => `--file-filter=${name.replace(/\|/gu, " ")} | ${patterns.join(" ")}`), ...(initial ? [`--filename=${initial.replace(/\/*$/u, "")}/`] : [])] };
    if (exists("kdialog")) return { command: "kdialog", args: (title, filter, initial) => ["--getopenfilename", initial || ".", filterPairs(filter).map(([name, patterns]) => `${patterns.join(" ")}|${name}`).join("\n"), "--title", title] };
    return null;
}
function commandOnPath(command: string, env: NodeJS.ProcessEnv = process.env): boolean {
    return (env.PATH ?? "").split(path.delimiter).some((dir) => dir && existsSync(path.join(dir, command)));
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv, spawnFn: SpawnLike, cancelCode: number | null): Promise<string | null> {
    return new Promise<string | null>((resolve, reject) => {
        const child = spawnFn(command, args, { env, windowsHide: true });
        let out = "", err = "";
        child.stdout?.on("data", (chunk: Buffer) => { out += chunk.toString("utf8"); });
        child.stderr?.on("data", (chunk: Buffer) => { err += chunk.toString("utf8"); });
        child.on("error", (error) => reject(new FileDialogError(500, `The file dialog could not be shown: ${error.message}`)));
        child.on("close", (code) => {
            if (cancelCode !== null && code === cancelCode) { resolve(null); return; } // cancelled
            if (code !== 0) { reject(new FileDialogError(500, `The file dialog could not be shown: ${err.trim().slice(0, 300) || `exit ${code}`}`)); return; }
            resolve(out.replace(/^﻿/u, "").trim() || null);
        });
    });
}

let open = false;
export async function pickFile(options: { title: string; filter?: string; initial?: string; platform?: string; env?: NodeJS.ProcessEnv; exists?: (command: string) => boolean; spawnFn?: SpawnLike }): Promise<string | null> {
    const platform = options.platform ?? process.platform;
    const env = options.env ?? process.env;
    const spawnFn = options.spawnFn ?? spawn;
    const title = options.title.slice(0, 200), filter = (options.filter ?? "").slice(0, 1000), initial = (options.initial ?? "").slice(0, 1000);
    if (platform !== "win32" && platform !== "linux") throw new FileDialogError(501, "Choosing a file with a dialog is supported on Windows and Linux.");
    if (open) throw new FileDialogError(409, "The file dialog is already open.");
    open = true;
    try {
        if (platform === "linux") {
            const dialog = linuxDialog(env, options.exists ?? ((command) => commandOnPath(command, env)));
            if (!dialog) throw new FileDialogError(501, "No file dialog is available here (a desktop with zenity or kdialog is needed).");
            return await run(dialog.command, dialog.args(title, filter, initial), env, spawnFn, 1);
        }
        return await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(SCRIPT, "utf16le").toString("base64")],
            { ...env, YAORI_PICK_TITLE: title, YAORI_PICK_FILTER: filter, YAORI_PICK_INITIAL: initial }, spawnFn, null);
    } finally { open = false; }
}
