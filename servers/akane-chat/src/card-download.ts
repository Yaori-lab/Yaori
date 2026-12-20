// v0.8.10.15: the file name of an exported Character Card. Akane Chat and Heaven's Door ship identical copies.

const WINDOWS_RESERVED = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\..*)?$/iu;

/** `<name>.png` with characters Windows does not allow in file names removed; `<id>.png` when nothing usable is left. */
export function cardDownloadFileName(name: string, id: string): string {
    const clean = (value: string) => value.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/gu, "").trim().replace(/[. ]+$/u, "").slice(0, 120).trim();
    const base = clean(name);
    if (base && !WINDOWS_RESERVED.test(base)) return `${base}.png`;
    const fallback = clean(id);
    return `${fallback && !WINDOWS_RESERVED.test(fallback) ? fallback : "character"}.png`;
}

/** Content-Disposition for a download: an ASCII filename plus the RFC 5987 filename* for any other characters. */
export function attachmentContentDisposition(fileName: string): string {
    const ascii = fileName.replace(/[^\x20-\x7e]|["\\%]/gu, "_");
    const encoded = encodeURIComponent(fileName).replace(/['()*]/gu, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
    return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
