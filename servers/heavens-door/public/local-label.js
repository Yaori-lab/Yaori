/**
 * v0.8.19.31 (the local models' names were "(local)", "(an address)" or nothing (Embedding)): every local model, LLM,
 * Embedding or image, is shown as "<name> (local:<the address of its URL>)", "(local:n/a)" without a URL, ", aux" kept for an Aux model.
 * The same letters in every language. The same rule as models-file.ts localModelLabel (the servers); a test compares them.
 * The same file in Akane Chat and Heaven's Door.
 */
/** This PC's own names (an address of a URL or of a page, without its brackets). T275: the one rule of the screens (app-window.js, local-servers.js). */
export function isThisPcHost(host) { return host === "127.0.0.1" || host === "localhost" || host === "::1"; }
/** The host of a URL without its brackets ("" when it is not a URL). T305, T309 (R13): the one rule of the screens (localModelLabel, local-status.js, local-llm-choice.js serversHere). */
export function hostOfUrl(url) {
    try { return new URL(url).hostname.replace(/^\[|\]$/gu, ""); } catch { return ""; } // not a URL: no host
}

export function localModelLabel(label, baseUrl) {
    const url = typeof baseUrl === "string" ? baseUrl.trim() : "";
    const host = url ? hostOfUrl(url) : "";
    const place = host || "n/a";
    let name = String(label ?? "").trim();
    let aux = false;
    const tail = /\s*\(([^()]*)\)\s*$/u.exec(name);
    if (tail) {
        const parts = tail[1].split(",").map((part) => part.trim());
        const placeLike = (part) => /^local(?::.*)?$/iu.test(part) || part === host || part === "n/a" || /^(?:\d{1,3}\.){3}\d{1,3}$/u.test(part) || /^localhost$/iu.test(part);
        if (parts.length > 0 && placeLike(parts[0]) && parts.slice(1).every((part) => /^aux$/iu.test(part))) { aux = parts.length > 1; name = name.slice(0, tail.index).trim(); }
    }
    return `${name || label} (local:${place}${aux ? ", aux" : ""})`;
}
