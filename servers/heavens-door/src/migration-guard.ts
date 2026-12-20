import type { IncomingMessage, ServerResponse } from "node:http";

/**
 * v0.8.15.47: while D4C migrates data from SillyTavern (its GET /api/status says writing), nothing
 * is changed from a screen: every browser request that changes something (POST / PUT / DELETE / PATCH with an Origin
 * header, which a browser always sends and a program calling from its own process does not) is refused with 409
 * `migration_in_progress`, and the screen says the migration is in progress. D4C's own requests (no Origin) and the
 * Characters' requests pass. Shutting the screen down stays possible (the migration stops after the item it writes).
 *
 * D4C's answer is kept for a short time, so a burst of requests asks it once. D4C not installed, not running or not
 * answering: nothing is migrating.
 */
export const MIGRATION_IN_PROGRESS_CODE = "migration_in_progress";
export const MIGRATION_IN_PROGRESS_MESSAGE = "D4C is migrating data from SillyTavern; nothing can be changed until the migration has finished or stopped.";
/** What a browser may still change during the migration: shutting the screen down. */
export const MIGRATION_ALLOWED_PATHS: readonly string[] = ["/api/admin/shutdown"];
const CACHE_MS = 2000;
const MUTATING_METHODS = new Set(["POST", "PUT", "DELETE", "PATCH"]);

export type MigrationGuard = {
    /** Whether D4C is writing now (cached for a moment). */
    writing(): Promise<boolean>;
    /** Refuses the request (409) when it is a browser change during the migration; returns whether it was refused. */
    refuse(req: IncomingMessage, res: ServerResponse): Promise<boolean>;
};

export function isBrowserMutation(req: IncomingMessage): boolean {
    return MUTATING_METHODS.has(String(req.method ?? "").toUpperCase()) && typeof req.headers.origin === "string";
}

/**
 * @param statusUrl D4C's status URL, or null when D4C is not installed (nothing is migrating then).
 * @param allowed paths a browser may still change during the migration (shutting down).
 */
export function createMigrationGuard(statusUrl: () => string | null, allowed: readonly string[], now: () => number = Date.now, fetchImpl: typeof fetch = fetch): MigrationGuard {
    let cached: { at: number; writing: boolean } | undefined;
    let pending: Promise<boolean> | undefined;
    let reportedUrlError = "";
    const ask = async (): Promise<boolean> => {
        let url: string | null;
        try { url = statusUrl(); reportedUrlError = ""; }
        catch (error) {
            // D4C is installed but its settings cannot be read: said once (until it can), and nothing is refused on a guess.
            const detail = error instanceof Error ? error.message : String(error);
            if (reportedUrlError !== detail) { reportedUrlError = detail; console.error(`[MigrationGuard] D4C's status cannot be asked for: ${detail}`); }
            return false;
        }
        if (!url) return false;
        try {
            const response = await fetchImpl(url, { signal: AbortSignal.timeout(2000) });
            if (!response.ok) return false;
            return ((await response.json()) as { writing?: unknown }).writing === true;
        } catch { return false; }
    };
    const writing = async (): Promise<boolean> => {
        if (cached && now() - cached.at < CACHE_MS) return cached.writing;
        if (!pending) pending = ask().then((value) => { cached = { at: now(), writing: value }; pending = undefined; return value; });
        return pending;
    };
    return {
        writing,
        async refuse(req, res) {
            if (!isBrowserMutation(req)) return false;
            const pathname = (req.url ?? "").split("?", 1)[0] ?? "";
            if (allowed.includes(pathname)) return false;
            if (!await writing()) return false;
            res.writeHead(409, { "content-type": "application/json; charset=utf-8" });
            res.end(JSON.stringify({ error: MIGRATION_IN_PROGRESS_MESSAGE, code: MIGRATION_IN_PROGRESS_CODE }));
            return true;
        },
    };
}
