import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, linkSync, unlinkSync } from "node:fs";
import path from "node:path";
import { writeFileDurableSync } from "./durable-file.ts";
import { requiredColumn } from "./stored-column.ts";
import { storedObject } from "./stored-file.ts";

export type EvidenceAcquisitionBasis = "system_recorded" | "co_present" | "external_source";
export type EvidenceReportRelation = "self_reported" | "participant_reported" | "not_applicable";
export type EvidencePreservation = "record_only" | "local_snapshot" | "local_original";
export type ClaimState = "unverified" | "corroborated" | "disputed" | "retracted";
export type SafetyState = "normal" | "quarantined";

export type WebEvidenceReference = {
    kind: "web";
    originalUrl: string;
    archivedUrl: string | null;
    archivedReferences?: Array<{ url: string; capturedAt: string }>;
    localPath: string;
    preferredReference: string;
    capturedAt: string;
    sha256: string;
    mimeType: "text/plain; charset=utf-8";
};

export type AttachmentEvidenceReference = {
    kind: "attachment";
    attachmentId: string;
    originalFileName: string;
    localPath: string;
    extractedTextPath: string;
    sha256: string;
    mimeType: string;
};

export type SystemEvidenceReference = {
    kind: "system";
    eventId: string;
    eventType: string;
    appVersion?: string | null;
};

export type ConversationEvidenceReference = {
    kind: "conversation";
    chatId: string;
    messageIds: string[];
    messageHashes?: string[];
};

export type OtherEvidenceReference = {
    kind: "other";
    locator: string;
};

export type EvidenceSourceReference =
    | WebEvidenceReference
    | AttachmentEvidenceReference
    | SystemEvidenceReference
    | ConversationEvidenceReference
    | OtherEvidenceReference;

const WINDOWS_ABSOLUTE = /^[a-z]:[\\/]/iu;

/**
 * Canonical path persisted in Evidence records. It is always relative to Akane Chat's
 * data root and always uses forward slashes, including on Windows.
 */
export function normalizeDataRelativePath(value: string, label = "localPath"): string {
    const raw = String(value ?? "").trim().replaceAll("\\", "/");
    if (!raw || raw.startsWith("/") || raw.startsWith("//") || WINDOWS_ABSOLUTE.test(raw)) {
        throw new Error(`${label} must be relative to the Akane Chat data root.`);
    }
    const parts = raw.split("/");
    if (parts.some((part) => !part || part === "." || part === "..")) {
        throw new Error(`${label} must not contain empty, dot, or parent-directory segments.`);
    }
    return parts.join("/");
}

export function resolveDataRelativePath(dataRoot: string, value: string, label = "localPath"): string {
    const normalized = normalizeDataRelativePath(value, label);
    const root = path.resolve(dataRoot);
    const resolved = path.resolve(root, ...normalized.split("/"));
    const relative = path.relative(root, resolved);
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
        if (!relative) return resolved;
        throw new Error(`${label} resolves outside the Akane Chat data root.`);
    }
    return resolved;
}

function validateHttpUrl(value: string, label: string): string {
    let url: URL;
    try { url = new URL(String(value ?? "").trim()); }
    catch { throw new Error(`${label} must be a valid http/https URL.`); }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
        throw new Error(`${label} must be a valid http/https URL.`);
    }
    url.username = "";
    url.password = "";
    return url.toString();
}

export function validateOptionalArchivedUrl(value: unknown): string | null {
    if (value == null || String(value).trim() === "") return null;
    return validateHttpUrl(String(value), "archivedUrl");
}

export function semanticKnowledgeDataRoot(rootDir: string): string {
    return path.resolve(rootDir, "..");
}

/** Only snapshot I/O failures are automatically retried, never invalid requests. */
export class EvidenceSnapshotSaveError extends Error {
    constructor(cause: unknown) {
        super(`Web Evidence snapshot save failed: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
        this.name = "EvidenceSnapshotSaveError";
    }
}

/** Return stored archive URLs only; source text and model-generated URLs are never used. */
export function storedWebArchiveUrls(value: string): string[] {
    // v0.8.22.34 (R10): a reference that cannot be read is the error of its one reader (it was "no archive" here, and the
    // recall named its origin without the archived copies).
    const ref = parseEvidenceSourceReference(value);
    if (ref.kind !== "web") return [];
    const candidates = [ref.archivedUrl, ...(ref.archivedReferences ?? []).map((item) => item.url)];
    return [...new Set(candidates.flatMap((candidate) => {
        if (typeof candidate !== "string" || candidate.length > 4096 || /[\u0000-\u0020\u007f]/u.test(candidate)) return [];
        try {
            const url = new URL(candidate);
            return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? [url.toString()] : [];
        } catch { return []; }
    }))];
}

/**
 * Persist an immutable local text snapshot for every captured Web source. This is
 * the stable fallback when no third-party archive URL is supplied. The live URL is
 * retained only as provenance and is never selected as preferredReference.
 */
export function preserveWebEvidence(input: {
    rootDir: string;
    characterId: string;
    sourceId: string;
    originalUrl: string;
    archivedUrl?: string | null;
    capturedAt: string;
    content: string;
}): WebEvidenceReference {
    const originalUrl = validateHttpUrl(input.originalUrl, "originalUrl");
    const archivedUrl = validateOptionalArchivedUrl(input.archivedUrl);
    const sha256 = createHash("sha256").update(input.content, "utf8").digest("hex");
    const dataRoot = semanticKnowledgeDataRoot(input.rootDir);
    const absolutePath = path.resolve(input.rootDir, "evidence", "web", input.characterId, input.sourceId, `${sha256}.txt`);
    const localPath = normalizeDataRelativePath(path.relative(dataRoot, absolutePath), "Web Evidence localPath");
    resolveDataRelativePath(dataRoot, localPath, "Web Evidence localPath");
    const capturedAt = new Date(input.capturedAt).toISOString();
    try {
        mkdirSync(path.dirname(absolutePath), { recursive: true });
        if (existsSync(absolutePath)) {
            const existingHash = createHash("sha256").update(readFileSync(absolutePath)).digest("hex");
            if (existingHash !== sha256) throw new Error("Existing Web Evidence snapshot hash does not match its path.");
        } else {
            const temporary = `${absolutePath}.${randomUUID()}.tmp`;
            try {
                writeFileDurableSync(temporary, input.content, { encoding: "utf8", flag: "wx", mode: 0o600 });
                // No-clobber promotion: a failed write cannot leave a truncated hash-addressed
                // snapshot that prevents recovery after the volume becomes writable again.
                try { linkSync(temporary, absolutePath); }
                catch (error) {
                    if ((error as NodeJS.ErrnoException).code !== "EEXIST"
                        || createHash("sha256").update(readFileSync(absolutePath)).digest("hex") !== sha256) throw error;
                }
            } finally { try { unlinkSync(temporary); } catch { /* best effort on a failed volume */ } }
        }
    } catch (error) { throw new EvidenceSnapshotSaveError(error); }
    return {
        kind: "web",
        originalUrl,
        archivedUrl,
        localPath,
        preferredReference: archivedUrl ?? localPath,
        capturedAt,
        sha256,
        mimeType: "text/plain; charset=utf-8",
    };
}

export function evidenceSourceReferenceJson(reference: EvidenceSourceReference): string {
    return JSON.stringify(reference);
}

/**
 * For the entry: an Evidence's reference as it is written (evidenceSourceReferenceJson): an object that says its kind. The
 * one place that says this shape: the reader below and the writer (semantic-knowledge-db.ts createEvidence) both use it.
 */
export function storedSourceReference(value: unknown): EvidenceSourceReference {
    const reference = storedObject(value);
    if (typeof reference.kind !== "string") throw new Error("\"kind\" is not a string");
    return reference as unknown as EvidenceSourceReference;
}
/**
 * The reference an Evidence holds (knowledge_evidence.source_reference_json), read through the one entry (v0.8.22.34, R10):
 * one that is not JSON, or does not say its kind, is an error of stored data naming the column and the Evidence.
 */
export function parseEvidenceSourceReference(value: string, evidenceId?: string): EvidenceSourceReference {
    return requiredColumn(value, `knowledge_evidence.source_reference_json${evidenceId ? ` of ${evidenceId}` : ""}`, storedSourceReference);
}
