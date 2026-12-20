// v0.8.19.148: the places a new Character could join (newCharacterVenues, for GET /api/admin/new-character/venues of
// Akane Chat's old "+ Add" dialog) are gone with that route; Heaven's Door's /create/ has its own (creation-routes.ts).

/** v0.8.18.5: a server PC's address as typed: an IPv4 or IPv6 address or a host name, nothing else (no scheme, port or path). */
export function remoteHostOf(value: unknown): string | null {
    const text = typeof value === "string" ? value.trim() : "";
    if (/^(?:\d{1,3}\.){3}\d{1,3}$/u.test(text)) return text.split(".").every((part) => Number(part) <= 255) ? text : null;
    const v6 = text.replace(/^\[|\]$/gu, "");
    if (/^[0-9A-Fa-f:]+$/u.test(v6) && v6.includes(":")) return `[${v6}]`;
    return /^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/u.test(text) ? text : null;
}
