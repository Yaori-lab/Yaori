/**
 * T336: the code of the body that answers a failed request of the interface between Akane Chat and a Character, the same file in
 * Akane Chat (src/interface-error-code.ts) and the Characters (independent-character-source/src/interface-error-code.ts). Each
 * side has one list of the codes it answers with (a type). An error thrown by another part may carry a code that is not of the
 * list (a file's ENOENT): that is a failure inside the answering program, not of what was sent, so the answer says
 * "internal_error" and the code is logged. An error with no code says "malformed_request".
 */
export function listedCodeOf<Code extends string>(error: unknown, listed: ReadonlySet<string>): Code | "malformed_request" | "internal_error" {
    const code = (error as { code?: unknown } | null)?.code;
    if (typeof code === "string" && listed.has(code)) return code as Code;
    if (code === undefined || code === null) return "malformed_request";
    console.error(`[IndependentCharacterIF] an error with the code ${String(code)}, which is not a code of the interface, is answered as internal_error: ${error instanceof Error ? error.message : String(error)}`);
    return "internal_error";
}
/** A refusal of a request of the interface: the HTTP status, a code of the side's list, and whether the same request may be sent again. */
export function refusal<Code extends string>(message: string, at: { status: number; code: Code; retryable?: boolean }): Error {
    return Object.assign(new Error(message), at);
}
