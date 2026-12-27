/**
 * T297 (a Character asked to stop while no AI model was in use had not ended a minute later; the console did not say what it
 * waited for): one stage of the shutdown, awaited. While it takes long, the console says what is waited for, every `noticeMs`
 * (10 seconds), until it is done, through `say` (the console). `what` is asked each time, so it names what is still left.
 */
export const SHUTDOWN_STAGE_NOTICE_MS = 10_000;
export async function shutdownStage<T>(say: (line: string) => void, what: () => string, work: Promise<T>, noticeMs = SHUTDOWN_STAGE_NOTICE_MS): Promise<T> {
    const started = Date.now();
    const notice = setInterval(() => say(`[Shutdown] still waiting for ${what()} (${Math.round((Date.now() - started) / 1000)} s).`), noticeMs);
    (notice as { unref?: () => void }).unref?.();
    try { return await work; } finally { clearInterval(notice); }
}
