/**
 * The one check of an attachment reference (its ID, name, kind and size), the same file in Akane Chat (src/attachment-ref.ts) and
 * the Characters (independent-character-source/src/attachment-ref.ts): Akane Chat refuses to keep an attachment the Characters
 * would refuse to receive (GPT audit 0.8.23.73, A73-02: an empty file was kept and sent, the Character refused it, and a Character
 * that read it on reconnecting could not catch up). v0.8.22.101 (R13): until then the Characters wrote it twice.
 * v0.8.22.101 (T86): any size above 0 (was at most 10 MiB). v0.8.23.2 (T101): a name of any length (was at most 240 characters).
 */
export const ATTACHMENT_REF_ERROR_CODES = ["attachment_ref_invalid", "attachment_type_invalid", "attachment_size_invalid", "attachment_id_invalid", "attachment_name_invalid"] as const;
export type AttachmentRefErrorCode = (typeof ATTACHMENT_REF_ERROR_CODES)[number];
export class AttachmentRefError extends Error {
    readonly code: AttachmentRefErrorCode;
    constructor(message: string, code: AttachmentRefErrorCode) { super(message); this.code = code; }
}

/** Each a refusal whose message begins with `what` ("Canonical attachment ID is invalid."), with the code of what is wrong. */
export function checkAttachmentRef(raw: unknown, what: string): void {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new AttachmentRefError(`${what} reference is invalid.`, "attachment_ref_invalid");
    const ref = raw as Record<string, unknown>;
    checkRefNaming(ref, what);
    if (typeof ref.mimeType !== "string" || !ref.mimeType.trim() || ref.mimeType.length > 160) throw new AttachmentRefError(`${what} MIME type is invalid.`, "attachment_type_invalid");
    if (!Number.isSafeInteger(ref.size) || (ref.size as number) <= 0) throw new AttachmentRefError(`${what} size is invalid.`, "attachment_size_invalid");
}

/** A reference's ID and file name (a plain name: no folder, no control characters). */
function checkRefNaming(ref: Record<string, unknown>, what: string): void {
    if (typeof ref.id !== "string" || !ref.id.trim() || ref.id.length > 256) throw new AttachmentRefError(`${what} ID is invalid.`, "attachment_id_invalid");
    if (typeof ref.name !== "string" || !ref.name.trim() || /[\\/\u0000-\u001f\u007f]/u.test(ref.name)) {
        throw new AttachmentRefError(`${what} name is invalid.`, "attachment_name_invalid");
    }
}
