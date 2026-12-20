let detailedLogsEnabled = false;

export function setDetailedDiagnosticsEnabled(enabled: boolean): void {
    detailedLogsEnabled = enabled;
}

/** v0.8.15.8: whether conversation text may appear in the logs (the detailed-logs setting; off by default). */
export function detailedDiagnosticsEnabled(): boolean {
    return detailedLogsEnabled;
}

function diagnosticDetail(error: unknown): string {
    if (error instanceof Error) return error.stack ?? error.message;
    return String(error);
}

/** Diagnostic-only logging. In normal server operation console.log is file-only. */
export function detailedDiagnostic(scope: string, message: string, error?: unknown): void {
    if (!detailedLogsEnabled) return;
    const suffix = error === undefined ? "" : `: ${diagnosticDetail(error)}`;
    console.log(`[${scope}] ${message}${suffix}`);
}
