let detailedLogsEnabled = false;

export function setDetailedDiagnosticsEnabled(enabled: boolean): void {
    detailedLogsEnabled = enabled;
}

function diagnosticDetail(error: unknown): string {
    if (error instanceof Error) return error.stack ?? error.message;
    return String(error);
}

/** Diagnostic-only logging, enabled by config/settings.json detailedLogs. console.log goes to data/log/console.txt. */
export function detailedDiagnostic(scope: string, message: string, error?: unknown): void {
    if (!detailedLogsEnabled) return;
    const suffix = error === undefined ? "" : `: ${diagnosticDetail(error)}`;
    console.log(`[${scope}] ${message}${suffix}`);
}
