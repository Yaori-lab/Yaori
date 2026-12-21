/**
 * R13: the one rule of which parts of outside text are credentials, for every program that lets such text leave it (a
 * Character's research log and venue messages, and Akane Chat's reports of Yaori's errors for the public). The same
 * file is in independent-character-source/src and servers/akane-chat/src (integration-tests shared-files checks it).
 * Credential forms (Bearer and Basic, key=value of the common credential names), keys by their usual shapes, and URL
 * credentials, query values and fragments (http, https, ws, wss) are redacted. Nothing else is changed or cut.
 */
export function withoutCredentials(text: string): string {
    return text
        .replace(/\b(Bearer|Basic)\s+[^\s"',;}]+/giu, "$1 [redacted]")
        .replace(/((?:["']?)(?:api[_-]?key|access[_-]?token|refresh[_-]?token|authorization|password|passwd|secret|token)(?:["']?)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&}]+)/giu, "$1[redacted]")
        .replace(/\b(?:sk|pk|rk|ghp|gho|ghs|github_pat|xox[abp]|AIza)[-_A-Za-z0-9]{12,}/gu, "[redacted]")
        .replace(/(?:https?|wss?):\/\/[^\s<>"']+/giu, (raw) => urlWithoutSecrets(raw, ["http:", "https:", "ws:", "wss:"]));
}

/** The URL without its user, password, query values and fragment; a protocol not in `protocols` is not shown. */
export function urlWithoutSecrets(value: string, protocols: readonly string[]): string {
    try {
        const url = new URL(value);
        if (!protocols.includes(url.protocol)) return "[non-http-url]";
        const query = url.search ? "?[query-omitted]" : "";
        url.username = ""; url.password = ""; url.search = ""; url.hash = "";
        return `${url.toString()}${query}`;
    } catch { return "[invalid-url]"; }
}
